// App shell + the voice loop.
// speech/typed text -> /api/understand -> slips -> explicit confirm ->
// /api/transactions (idempotent request_id; queued on this phone when offline).

import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Munshi } from './Munshi.jsx';
import { Icon } from './icons.jsx';
import { STR, TYPE, LANGS, tr } from './i18n.js';
import { api, enqueue, flushQueue, queued, inr, inrR, rid, istToday, store } from './lib.js';
import { pickEngine, listen, say, stopSpeaking } from './voice.js';
import { Home, Khata, Hisaab, Stock, Entries } from './Screens.jsx';
import { TalkSheet, Sheets } from './Sheets.jsx';
import { Onboarding } from './Onboarding.jsx';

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

export function App() {
  const [lang, setLangState] = useState(() => store.get('lang', 'hi'));
  const [muted, setMuted] = useState(() => store.get('muted', false));
  const [shop, setShopState] = useState(() => store.get('shop', ''));
  const [tab, setTab] = useState('home');
  const [onboarded, setOnboarded] = useState(() => store.get('onboarded', false));
  const [config, setConfig] = useState(null);
  const [engine, setEngine] = useState('none');
  const [data, setData] = useState({ snapshot: null, customers: [], products: [], todayTx: [] });
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [pendingSync, setPendingSync] = useState(queued().length);
  const [mic, setMic] = useState('idle');
  const [live, setLive] = useState('');
  const [sheet, setSheet] = useState(null);
  const [toast, setToast] = useState(null);
  const [, bump] = useReducer((x) => x + 1, 0);

  // conversation lives in refs: async handlers always see the latest version
  const talk = useRef({ open: false, feed: [], line: null });
  const ctx = useRef({ lastCustomerId: null, turns: [], saved: [] });
  const listener = useRef(null);
  const closeTimer = useRef(null);

  const t = (k, vars) => tr(STR[k], lang, vars);
  const L = (obj, vars) => tr(obj, lang, vars);
  const setLang = (l) => { setLangState(l); store.set('lang', l); };
  const speechLang = LANGS.find((x) => x.id === lang)?.speech || 'hi-IN';

  const showToast = (msg) => { setToast(msg); clearTimeout(showToast.t); showToast.t = setTimeout(() => setToast(null), 2800); };

  async function refresh() {
    try {
      const [snapshot, customers, products, todayTx] = await Promise.all([
        api('/api/snapshot'), api('/api/customers'), api('/api/products'), api(`/api/transactions?date=${istToday()}&limit=60`),
      ]);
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
  function speak(textObj) {
    talk.current.line = textObj;
    bump();
    if (muted) return;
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
    const p = pending();
    p.forEach((c) => { c.state = 'cancelled'; });
    talk.current = { open: false, feed: [], line: null };
    bump();
    if (p.length) showToast(t('cancelled'));
  }
  function maybeAutoClose() {
    clearTimeout(closeTimer.current);
    const hasTalk = feed().some((f) => f.kind === 'answer' || f.kind === 'bot');
    if (!unresolved().length && !hasTalk) closeTimer.current = setTimeout(() => { talk.current = { open: false, feed: [], line: null }; bump(); }, 3200);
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
    let r;
    try {
      const useEnglish = english && !/[ऀ-ॿ]/.test(text) && !/[a-z]/i.test(text);
      r = await api('/api/understand', { method: 'POST', body: { text: useEnglish ? english : text, context } });
      if (r.kind === 'unknown' && english && english !== text) r = await api('/api/understand', { method: 'POST', body: { text: english, context } });
    } catch (e) {
      setMic('idle');
      const msg = e.network ? STR.offlineBanner : { hi: e.message, hinglish: e.message, en: e.message };
      addBot(msg, { error: true, retry: { text, source } });
      speak(msg);
      return;
    }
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
      readBack(added.map((c) => c.p));
      return;
    }
    addBot(STR.notUnderstood, { error: true });
    speak(STR.notUnderstood);
  }

  function readBack(props) {
    const first = props[0];
    const blk = blockers(first);
    if (blk.length) {
      const iss = (first.issues || []).find((i) => i.blocking && blk.includes(i.field));
      speak(iss ? iss.message : { hi: 'कुछ जानकारी बाकी है।', hinglish: 'Kuch jaankari baaki hai.', en: 'Some details are missing.' });
      return;
    }
    const one = (p) => {
      if (p.type === 'stock_set' || p.type === 'stock_add') {
        const nm = p.product?.name.split(' (')[0];
        return { hi: `${nm}, ${p.quantity} ${p.unit || ''}, ${TYPE[p.type].hi}`, en: `${nm}, ${p.quantity} ${p.unit || ''}, ${TYPE[p.type].en}` };
      }
      const who = p.customer?.name ? `${p.customer.name}, ` : '';
      const amt = p.amount > 0 ? inrR(p.amount) : '';
      return { hi: `${who}${amt}, ${TYPE[p.type]?.hi || ''}`, en: `${who}${amt}, ${TYPE[p.type]?.en || ''}` };
    };
    const parts = props.map(one);
    speak({ hi: parts.map((x) => x.hi).join('। ') + '। सही है?', hinglish: parts.map((x) => x.hi).join('. ') + '. Sahi hai?', en: parts.map((x) => x.en).join('. ') + '. Is that right?' });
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
    feed().push({ kind: 'card', id: rid(), p: { type: 'reverse', target, amount: target.amount, issues: [] }, state: 'pending', request_id: rid(), source: 'manual' });
    speak({ hi: 'यह एंट्री वापस लेनी है? पुष्टि कीजिए।', hinglish: 'Yeh entry wapas leni hai? Pushti kijiye.', en: 'Reverse this entry? Please confirm.' });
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
    readBack([p]);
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
      body = { request_id: c.request_id, type: p.type, amount: p.amount, business_date: p.business_date, category: p.category, payment_mode: p.payment_mode, product_id: p.product?.id, quantity: p.quantity, unit: p.unit, transcript: c.transcript, source: c.source, note: p.note };
      if (p.customer?.status === 'matched') body.customer_id = p.customer.id;
      if (p.customer?.status === 'new') body.new_customer_name = p.customer.name;
    }
    try {
      const res = await api(path, { method: 'POST', body });
      c.state = 'saved';
      if (p.type === 'reverse') { p.target.reversed = true; c.afterBalance = res.customer?.balance_paise; }
      else if (path === '/api/stock') c.stockAfter = res.product.quantity;
      else {
        c.saved = res.transaction; c.afterBalance = res.customer?.balance_paise; c.customerName = res.customer?.name;
        ctx.current.saved.push({ ...res.transaction, customer_name: res.customer?.name });
        if (res.customer) ctx.current.lastCustomerId = res.customer.id;
      }
      bump();
      await refresh();
      speak(savedLine(c));
      maybeAutoClose();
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
      speak({ hi: 'सेव नहीं हुआ। ' + e.message, hinglish: 'Save nahi hua. ' + e.message, en: 'Not saved. ' + e.message });
    }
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
    return { hi: `हो गया, ${inrR(p.amount)} दर्ज हुआ।`, hinglish: `Ho gaya, ${inrR(p.amount)} darj hua.`, en: `Done, ${inrR(p.amount)} recorded.` };
  }

  // ---------------------------------------------------------------- mic
  function onMic() {
    if (mic === 'listening') { listener.current?.stop(); return; }
    if (mic === 'processing') return;
    stopSpeaking();
    if (engine === 'none') { beginTurn(); addBot(STR.noSpeech, { error: true }); speak(STR.noSpeech); return; }
    beginTurn();
    setMic('listening');
    setLive('');
    listener.current = listen(engine, speechLang, {
      onInterim: (txt) => setLive(txt),
      onFinal: (r) => handleUtterance(r.text, 'voice', r.engine === 'sarvam' ? `Sarvam · ${r.language || ''}` : r.language, r.english),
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
    onMic, handleUtterance, save, queueReverse, closeTalk, refresh, speak, showToast,
    openSheet: (kind, payload) => setSheet({ kind, payload }), closeSheet: () => setSheet(null),
    setTab, talk: talk.current, bump, ctx: ctx.current,
    toggleMute: () => { setMuted((m) => { store.set('muted', !m); if (!m) stopSpeaking(); return !m; }); },
  };

  const Screen = { home: Home, khata: Khata, hisaab: Hisaab, stock: Stock, entries: Entries }[tab];
  const tabs = [['home', 'home', 'navToday'], ['khata', 'book', 'navKhata'], null, ['hisaab', 'chart', 'navHisaab'], ['stock', 'box', 'navStock']];

  if (!onboarded) return <Onboarding lang={lang} setLang={setLang} shop={shop} setShop={app.setShop} onDone={() => { store.set('onboarded', true); setOnboarded(true); }} />;

  return (
    <div className="shell">
      <header className="top">
        <a className="logo" href="/" onClick={(e) => { e.preventDefault(); setTab('home'); }} aria-label="Munshi — home">
          <Munshi framed size={40} title="" />
        </a>
        <div className="title">
          <b lang="hi">{tab === 'home' ? (shop || t('myShop')) : t({ khata: 'navKhata', hisaab: 'navHisaab', stock: 'navStock', entries: 'allEntries' }[tab] || 'navToday')}</b>
          <span className="date">{istToday().split('-').reverse().join('·')}</span>
        </div>
        {!online ? (
          <span className="chip off"><Icon name="offline" size={16} />{t('offline')}</span>
        ) : pendingSync > 0 ? (
          <span className="chip sync"><Icon name="sync" size={16} />{pendingSync}</span>
        ) : null}
        <button className="ibtn" onClick={app.toggleMute} aria-label={t('sound')} aria-pressed={!muted}><Icon name={muted ? 'mute' : 'speaker'} size={20} /></button>
        <button className="ibtn" onClick={() => app.openSheet('settings')} aria-label={t('settings')}><Icon name="sliders" size={20} /></button>
      </header>
      {!online && <div className="banner" role="status"><Icon name="offline" size={18} /><span>{t('offlineBanner')}</span></div>}

      <main id="main">{data.snapshot ? <Screen app={app} /> : <div className="empty" style={{ marginTop: 24 }}><Munshi expression="thinking" size={56} />{t('thinking')}</div>}</main>

      <nav className={`nav ${tab === 'home' ? 'four' : ''}`} aria-label="Sections">
        {tabs.filter((x) => x || tab !== 'home').map((x, i) => x ? (
          <button key={x[0]} className="tab" aria-current={tab === x[0] ? 'page' : undefined} onClick={() => setTab(x[0])}>
            <Icon name={x[1]} /><span>{t(x[2])}</span>
          </button>
        ) : (
          <div key="fab" className="fab-slot">
            <button className="fab" data-state={mic} onClick={onMic} aria-label={mic === 'listening' ? 'Stop' : t('tapToSpeak')}>
              {mic === 'processing' ? <span className="spinner" /> : <Icon name="mic" size={28} />}
            </button>
            <span aria-hidden="true">{t('speak')}</span>
          </div>
        ))}
      </nav>

      {talk.current.open && <TalkSheet app={app} />}
      {sheet && <Sheets app={app} sheet={sheet} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
