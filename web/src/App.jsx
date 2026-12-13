import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { House, BookOpenText, Package, ChartBar, Plus, WifiSlash, ArrowsClockwise } from '@phosphor-icons/react';
import { STR, tr, defaultLang, defaultSpeech } from './i18n.js';
import { store } from './lib.js';
import { pickEngine, stopSpeaking } from './voice.js';
import { Home } from './screens/Home.jsx';
import { Sales } from './screens/Sales.jsx';
import { Khata } from './screens/Khata.jsx';
import { Customer } from './screens/Customer.jsx';
import { Stock } from './screens/Stock.jsx';
import { Supplier, SupplierEntry } from './screens/Supplier.jsx';
import { OrderList } from './screens/OrderList.jsx';
import { StockEdit } from './screens/StockEdit.jsx';
import { Stats } from './screens/Stats.jsx';
import { CloseDay } from './screens/CloseDay.jsx';
import { DayClosed } from './screens/DayClosed.jsx';
import { GuidedTour } from './screens/GuidedTour.jsx';
import { Settings } from './screens/Settings.jsx';
import { Talk } from './Talk.jsx';
import { launchFromMic } from './talk/orb.jsx';
import { ConfirmSheet } from './sheets/controls.jsx';
import { Sheets } from './Sheets.jsx';
import { Onboarding } from './Onboarding.jsx';
import { useToast, Bars, Logo, cx } from './ui.jsx';
import { blockers, billReady } from './saveSafety.js';
import { useShopData } from './voice/useShopData.js';
import { useSession } from './voice/session.js';
import { createActions } from './voice/actions.js';
import { createSaves } from './voice/saves.js';
import { createBill } from './voice/bill.js';
import { createReplies } from './voice/replies.js';
import { usePreview } from './voice/usePreview.js';
import { createTurns } from './voice/turns.js';
import { createMicrophone } from './voice/microphone.js';

// Screens reachable from the bottom bar, and the parent tab of each pushed screen.
const TABS = ['home', 'khata', 'stock', 'stats'];
const PARENT = { sales: 'home', customer: 'khata', order: 'stock', closeDay: 'home', closed: 'home', settings: 'home' };

const SCREENS = { home: Home, khata: Khata, customer: Customer, stock: Stock, stockEdit: StockEdit, supplier: Supplier, supplierEntry: SupplierEntry, order: OrderList, stats: Stats, sales: Sales, closeDay: CloseDay, closed: DayClosed, settings: Settings };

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
  const [engine, setEngine] = useState('none');
  const [sheet, setSheet] = useState(null);
  const [touring, setTouring] = useState(false);
  const [, bump] = useReducer((x) => x + 1, 0);
  // conversation lives in refs: async handlers always see the latest version
  const talk = useRef({ open: false, feed: [], line: null });
  const feed = () => talk.current.feed;
  function findCard(id) { return feed().find((f) => f.kind === 'card' && f.id === id); }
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

  const [reviews, setReviews] = useState([]);
  const confirmAdvance = issue => new Promise(res => setReviews(list => [...list,
    { text: L(issue.message), yes: t('save'), advance: true, res },
  ]));
  const shopData = useShopData({ bump, t, showToast, findCard, confirmAdvance });
  const { config, data, loadFailed, online, pendingSync, refresh, rejected, sync } = shopData;
  const session = useSession({ lang, muted, bump, talk, t, showToast, feed, shopData });
  const { mic, live, ctx, counterOn, setCounter, tapStop, setTapStop, counter, speak, cards, demoBill, beginTurn, closeTalk } = session;
  const actions = createActions({ lang, setSheet, bump, t, L, showToast, toastAdd, shopData });
  const { post, share, whatsapp, announce, undoSave } = actions;
  const saves = createSaves({ lang, go, setSheet, bump, talk, t, showToast, toastAdd, findCard, shopData, session, actions });
  const { save, switchSaved, replaceSaved } = saves;
  const bill = createBill({ lang, bump, talk, feed, shopData, session, saves });
  const { billTotal, editBill, lodgeBill } = bill;
  const replies = createReplies({ bump, talk, feed, shopData, session, saves, bill });
  const { resolved, queueReverse } = replies;
  const livePreview = usePreview({ bump, talk, session, bill });
  const { preview } = livePreview;
  const turns = createTurns({ muted, screen, go, bump, talk, feed, session, saves, bill, replies, livePreview });
  const { handleUtterance } = turns;
  const microphone = createMicrophone({ engine, bump, talk, speechLang, session, livePreview, turns });
  const { onMic, onStockMic, pauseCounter } = microphone;
  useEffect(() => { if (config) setEngine(pickEngine(config)); }, [config]);
  useEffect(() => { document.documentElement.lang = lang === 'ta' ? 'ta' : lang === 'en' ? 'en' : 'hi'; }, [lang]);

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
    onMic, onStockMic, demoBill, linesOf: bill.linesOf, replaceSaved, bill: talk.current.bill, hearing: preview.current.lines, billTotal, billReady, editBill, lodgeBill, stockMode: talk.current.stockMode || null, screen, pauseCounter, counterOn, setCounter, tapStop, setTapStop, counterLog: counter.current.log, switchSaved, handleUtterance, save, post, confirmAdvance, resolved, announce, undoSave, share, whatsapp, queueReverse, closeTalk: () => { livePreview.clearPreview(); closeTalk(); }, refresh, speak, showToast, showToastUndo, toastAdd, mode, setMode,
    openSheet: (kind, payload) => setSheet({ kind, payload }), closeSheet: () => setSheet(null),
    // the app's own sheet instead of the browser's grey confirm box
    confirm: (text, yes) => new Promise((res) => setSheet({ kind: 'confirm', payload: { text, yes, res } })),
    startTour: () => setTouring(true), touring,
    setTab, go, route: screen, talk: talk.current, bump, ctx: ctx.current, beginTurn,
    bigText, setBigText: (v) => { setBigText(v); store.set('bigText', v); },
    toggleMute: () => { setMuted((m) => { store.set('muted', !m); if (!m) stopSpeaking(); return !m; }); },
  };

  if (!onboarded) return <Onboarding lang={lang} setLang={setLang} shop={shop} setShop={app.setShop} onDone={() => { store.set('onboarded', true); setOnboarded(true); }} />;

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
          {rejected ? t('syncRejected') : !online ? t('offlineBanner') : t('pendingSync', { n: pendingSync })}
          {online && pendingSync > 0 && <button type="button" className="min-h-11 shrink-0 rounded-full bg-white px-3 text-ink" onClick={() => sync(true)}>{t('retry')}</button>}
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
      {touring && <GuidedTour app={app} onEnd={() => setTouring(false)} />}
      {reviews.length > 0 && <ConfirmSheet app={app} payload={reviews[0]} close={() => setReviews(list => list.slice(1))} />}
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
