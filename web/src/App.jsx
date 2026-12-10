// App shell + the voice loop.
// speech/typed text -> /api/understand -> slips -> saved at once when nothing is unclear
// (Undo and Edit stay one tap away); Munshi asks only when something is missing or ambiguous.
// /api/transactions uses an idempotent request_id; entries queue on this phone when offline.

import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { House, BookOpenText, Package, ChartBar, Plus, WifiSlash, ArrowsClockwise } from '@phosphor-icons/react';
import { STR, TYPE, LANGS, tr } from './i18n.js';
import { api, enqueue, flushQueue, queued, inr, inrR, rid, istToday, store, buzz, deviceName, billNo, editPayload } from './lib.js';
import { pickEngine, listen, say, stopSpeaking } from './voice.js';
import { Home, Khata, Customer, Stock, OrderList, Stats, Sales, CloseDay, DayClosed, Settings } from './Screens.jsx';
import { Talk } from './Talk.jsx';
import { Sheets } from './Sheets.jsx';
import { Onboarding } from './Onboarding.jsx';
import { useToast, Bars, cx, initials } from './ui.jsx';

const MONEY = new Set(['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase']);

export function blockers(p) {
  const b = [];
  if (p.type === 'reverse') return b;
  if (!p.type) b.push('type');
  if (MONEY.has(p.type) && !(p.amount > 0)) b.push('amount');
  if ((p.type === 'credit_sale' || p.type === 'collection') && !['matched', 'new'].includes(p.customer?.status)) b.push('customer');
  if ((p.issues || []).some((i) => i.blocking && i.field === 'mode')) b.push('mode');
  if ((p.type === 'stock_set' || p.type === 'stock_add') && (p.quantity == null || !(p.quantity >= 0))) b.push('quantity');
  if ((p.type === 'stock_set' || p.type === 'stock_add') && !p.product) b.push('product');
  return b;
}
export function dropIssues(p, field) {
  p.issues = (p.issues || []).filter((i) => !(i.field === field && (i.blocking || i.code === 'customer_fuzzy' || i.code === 'collection_exceeds')));
}

// Screens reachable from the bottom bar, and the parent tab of each pushed screen.
const TABS = ['home', 'khata', 'stock', 'stats'];
const PARENT = { sales: 'home', customer: 'khata', order: 'stock', closeDay: 'home', closed: 'home', settings: 'home' };

export function App() {
  const [lang, setLangState] = useState(() => store.get('lang', 'en'));
  const [muted, setMuted] = useState(() => store.get('muted', false));
  const [bigText, setBigText] = useState(() => store.get('bigText', false));
  // Larger text for older eyes: every font size is in rem, so the root size scales all text.
  useEffect(() => { document.documentElement.style.fontSize = bigText ? '112.5%' : ''; }, [bigText]);
  const [shop, setShopState] = useState(() => store.get('shop', ''));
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
  // Only the newest refresh() may write data, so a slow older one cannot hide a new entry.
  const refreshSeq = useRef(0);

  const t = (k, vars) => tr(STR[k], lang, vars);
  const L = (obj, vars) => tr(obj, lang, vars);
  const setLang = (l) => { setLangState(l); store.set('lang', l); };
  const speechLang = LANGS.find((x) => x.id === lang)?.speech || 'hi-IN';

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
    } catch (e) {
      if (e.network) setOnline(false);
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
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(iv); };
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
  function beginTurn() {
    clearTimeout(closeTimer.current);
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
    talk.current = { open: false, feed: [], line: null };
    bump();
    if (p.length) showToast(t('cancelled'));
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
      const msg = e.network ? STR.offlineBanner : { hi: e.message, hinglish: e.message, en: e.message };
      addBot(msg, { error: true, retry: { text, source } });
      speak(msg);
      return;
    }
    if (gen !== turnGen.current) return; // closed while Munshi was reading it
    setMic('idle');
    route(r, text, source);
  }

  function route(r, text, source) {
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
      if (unclear.length) askFor(unclear[0].p);
      return;
    }
    addBot(STR.notUnderstood, { error: true });
    speak(STR.notUnderstood);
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
    if (f.amount != null) { p.amount = f.amount; dropIssues(p, 'amount'); }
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
        c.saved = res.transaction; c.afterBalance = res.customer?.balance_paise; c.customerName = res.customer?.name; c.stockLeft = res.stock;
        ctx.current.saved.push(Object.assign(res.transaction, { customer_name: res.customer?.name }));
        if (res.customer) ctx.current.lastCustomerId = res.customer.id;
      }
      bump();
      buzz([20, 60, 20]);
      await refresh();
      speak(savedLine(c));
      // Undo stays available for 6 s even after the sheet closes (reversal, never a delete).
      if (c.saved && !talk.current.open) {
        const x = c.saved;
        toastAdd({
          title: tr(savedLine(c), lang), description: [c.stockLeft && stockLine(c.stockLeft), x.bill_no ? `${t('bill')} ${billNo(x.bill_no)}` : null].filter(Boolean).join(' · '),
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
      if (navigator.share) await navigator.share({ text });
      else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    } catch { /* share cancelled */ }
  }
  /** Draft a reorder message to the supplier for a low item. */
  function reorder(p) {
    const need = Math.max(1, Math.round(p.low_threshold * 3 - p.quantity));
    share(t('reorderMsg', { item: p.name.split(' (')[0], qty: `${need} ${p.unit}`, shop: shop || t('myShop') }));
  }
  /** Toast for an entry saved from a form or Touch mode: Undo (a reversal) and Edit (a correction). */
  function announce(res) {
    const x = res.transaction;
    buzz([20, 60, 20]);
    const who = res.customer?.name ? ` · ${res.customer.name}` : '';
    toastAdd({
      title: `${t('saved')}: ${tr(TYPE[x.type], lang)} ${inr(x.amount_paise)}${who}`, description: x.bill_no ? `${t('bill')} ${billNo(x.bill_no)}` : null,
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
    const what = TYPE[p.type] || {};
    return { hi: `लिख लिया: ${what.hi || ''} ${inrR(p.amount)}।`, hinglish: `Likh liya: ${what.hinglish || ''} ${inrR(p.amount)}.`, en: `Saved: ${(what.en || '').toLowerCase()} of ${inrR(p.amount)}.`, ta: `பதிவு: ${what.ta || ''} ${inrR(p.amount)}.` };
  }

  // ---------------------------------------------------------------- mic
  function onMic() {
    if (mic === 'listening') { listener.current?.stop(); return; }
    if (mic === 'processing') return;
    stopSpeaking();
    if (engine === 'none') { beginTurn(); addBot(STR.noSpeech, { error: true }); speak(STR.noSpeech); return; }
    beginTurn();
    setMic('listening');
    buzz(30);
    setLive('');
    const gen = turnGen.current;
    listener.current = listen(engine, speechLang, {
      onInterim: (txt) => setLive(txt),
      onFinal: (r) => gen === turnGen.current && handleUtterance(r.text, 'voice', r.engine === 'sarvam' ? `Sarvam · ${r.language || ''}` : r.language, r.english),
      onError: (msg) => {
        const denied = /permission|ijaazat|allow/i.test(msg);
        addBot(denied ? STR.micBlocked : { hi: msg, hinglish: msg, en: msg }, { error: true });
        speak(denied ? STR.micBlocked : { hi: msg, hinglish: msg, en: msg });
      },
      onEnd: () => setMic((m) => (m === 'listening' ? 'idle' : m)),
    });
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
    lang, setLang, t, L, data, config, engine, mic, live, mood, muted, online, pendingSync,
    onMic, handleUtterance, save, post, resolved, announce, undoSave, share, reorder, queueReverse, closeTalk, refresh, speak, showToast, showToastUndo, toastAdd, mode, setMode,
    openSheet: (kind, payload) => setSheet({ kind, payload }), closeSheet: () => setSheet(null),
    setTab, go, route: screen, talk: talk.current, bump, ctx: ctx.current, beginTurn,
    bigText, setBigText: (v) => { setBigText(v); store.set('bigText', v); },
    toggleMute: () => { setMuted((m) => { store.set('muted', !m); if (!m) stopSpeaking(); return !m; }); },
  };

  if (!onboarded) return <Onboarding lang={lang} setLang={setLang} shop={shop} setShop={app.setShop} onDone={() => { store.set('onboarded', true); setOnboarded(true); }} />;

  const SCREENS = { home: Home, khata: Khata, customer: Customer, stock: Stock, order: OrderList, stats: Stats, sales: Sales, closeDay: CloseDay, closed: DayClosed, settings: Settings };
  const Screen = SCREENS[screen.name] || Home;
  const showNav = TABS.includes(screen.name);
  const nav = [['home', House, L({ en: 'Home', hi: 'होम', hinglish: 'Home', ta: 'முகப்பு' })], ['khata', BookOpenText, L({ en: 'Khata', hi: 'खाता', hinglish: 'Khata', ta: 'கணக்கு' })], null, ['stock', Package, L({ en: 'Stock', hi: 'माल', hinglish: 'Stock', ta: 'சரக்கு' })], ['stats', ChartBar, L({ en: 'Stats', hi: 'हिसाब', hinglish: 'Stats', ta: 'புள்ளிவிவரம்' })]];
  const ni = nav.findIndex((n) => n && n[0] === tab);
  const touchMode = mode === 'touch';
  const micAction = touchMode ? () => app.openSheet('touch', {}) : onMic;
  const micLabel = touchMode ? L({ en: 'New sale', hi: 'नई बिक्री', hinglish: 'Nayi sale', ta: 'புதிய விற்பனை' }) : mic === 'listening' ? t('stop') : t('tapToSpeak');
  const skip = L({ hi: 'मुख्य भाग पर जाएँ', hinglish: 'Main content par jaayein', en: 'Skip to content', ta: 'உள்ளடக்கத்திற்கு செல்' });

  return (
    <div className="relative mx-auto min-h-dvh max-w-[480px] bg-paper text-ink">
      <a href="#main" className="sr-only z-50 rounded-full bg-forest px-4 py-2 text-lime focus:not-sr-only focus:fixed focus:top-2 focus:left-2">{skip}</a>
      {(!online || pendingSync > 0) && (
        <div role="status" className="sticky top-0 z-30 flex items-center justify-center gap-2 bg-ink px-4 py-2 pt-[max(8px,env(safe-area-inset-top))] text-[0.875rem] font-semibold text-white">
          {!online ? <WifiSlash weight="bold" /> : <ArrowsClockwise weight="bold" />}
          {!online ? t('offlineBanner') : t('pendingSync', { n: pendingSync })}
        </div>
      )}
      <main id="main" className={cx('min-h-dvh pt-[max(12px,env(safe-area-inset-top))]', showNav ? 'pb-[calc(124px+env(safe-area-inset-bottom))]' : 'pb-10')}>
        {data.snapshot ? <Screen app={app} key={screen.name + (screen.id || '')} /> : <Loading app={app} />}
      </main>

      {showNav && (
        // Floating dark bar: four tabs around the lime mic (or + in Touch mode).
        <nav aria-label={L({ en: 'Sections', hi: 'हिस्से', hinglish: 'Sections' })} className="fixed inset-x-0 bottom-[max(20px,env(safe-area-inset-bottom))] z-20 mx-auto max-w-[480px] px-5">
          <div className="relative grid h-[72px] grid-cols-5 items-center rounded-full bg-[rgba(15,31,23,.94)] shadow-nav backdrop-blur-[16px]">
            {ni >= 0 && <span aria-hidden="true" className="absolute top-3 size-12 rounded-full bg-lime/16 transition-[left] duration-[400ms] ease-[cubic-bezier(.2,.9,.3,1.1)]" style={{ left: `calc(${ni} * 20% + 10% - 24px)` }} />}
            {nav.map((n) => n ? (() => {
              const [key, I, label] = n; const on = tab === key;
              return (
                <button key={key} type="button" aria-label={label} aria-current={on ? 'page' : undefined} onClick={() => setTab(key)}
                  className={cx('relative grid h-[72px] place-items-center border-0 bg-transparent text-[1.375rem] transition-colors duration-300', on ? 'text-lime' : 'text-white/55')}>
                  <I weight={on ? 'fill' : 'regular'} />
                </button>
              );
            })() : (
              <button key="mic" type="button" aria-label={micLabel} onClick={micAction} data-state={mic}
                className="relative grid h-[72px] place-items-center border-0 bg-transparent">
                <span className="mic-ball grid size-[58px] place-items-center rounded-full text-[1.5rem] text-forest">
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

function Loading({ app }) {
  return (
    <div className="flex flex-col items-center gap-4 pt-40 text-sub" role="status">
      <img src="/brand/munshi-face.png" alt="" className="size-16 animate-pulse" />
      <span className="text-[0.9375rem] font-semibold">{app.t('thinking')}</span>
    </div>
  );
}
