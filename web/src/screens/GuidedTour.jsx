import { useEffect, useRef, useState } from 'react';
import { tour } from '../lib.js';
import { isSpeaking, say, stopSpeaking } from '../voice.js';

// Settings → Live demo: a two-minute guided tour of the real app, in four chapters.
// Built to product-tour research: short (4 chapters), value first (a voice bill), each caption
// anchored to the real element it explains, a visible progress bar, and the viewer in control
// (pause, back, next, close; Esc and arrow keys). Speech is scripted (no mic) and every save goes
// to a private sample shop on the server (x-munshi-tour), never to this book.

const MIC = ['nav button[data-state]'];

const CHAPTERS = [
  {
    title: 'Bolkar bill',
    async play({ show, open, listen, press }) {
      await open('home');
      await show(MIC, 'Bas boliye', 'Mic dabaiye aur saamaan waise hi boliye jaise counter par bolte hain.');
      await listen('do kilo cheeni aur teen Maggi');
      await show(null, 'Bill apne aap banta hai', 'Saamaan, maatra, daam aur total, bolte bolte bhar jaate hain.');
      await listen('aur ek Parle-G bhi');
      await show(null, 'Kuch chhoot gaya? Bas boliye', 'Nayi line jud gayi. Kisi bhi line ko tap karke badal sakte hain.');
      await listen('Ramesh ke khate mein likh do');
      await show(['button', 'Bill likhein'], 'Udhaar bhi bolkar', 'Grahak ka naam liya, bill uske khate mein. Ek tap mein likha jaata hai.');
      await press(['button', 'Bill likhein'], (app) => app.lodgeBill());
    },
  },
  {
    title: 'Khata',
    async play({ show, open, view, listen, ramesh }) {
      await open('khata');
      await show('section.card-khata', 'Kisse kitna lena hai', 'Kul udhaar aur woh kitna purana hai. WhatsApp par yaad dilana ek tap.');
      await view('customer', { id: ramesh() });
      await show(null, 'Har grahak ka poora hisaab', 'Ramesh ka abhi ka bill sabse upar, saath mein har pichhla len-den.');
      await listen('Ramesh ne sau rupaye wapas diye');
      await show(null, 'Paise aaye, khata ghata', 'Sau rupaye jama hue. Baaki apne aap kam ho gaya.');
    },
  },
  {
    title: 'Poochiye',
    async play({ show, open, listen }) {
      await open('home');
      await show(MIC, 'Hisaab ka sawaal, bolkar', 'Jo jaanna ho, apni zubaan mein poochiye.');
      await listen('Sabse zyada udhaar kiska hai?');
      await show(null, 'Jawab aapke record se', 'Har ginti aapki apni entries se hoti hai, andaaze se nahi.');
      await listen('Pichle hafte sabse zyada bikri kis din hui?');
      await show(null, 'Hafte ka sabse achha din', 'Kab bheed hoti hai, ab pata hai.');
    },
  },
  {
    title: 'Maal aur Hisaab',
    async play({ show, open }) {
      await open('stock');
      await show('section.card-maal', 'Kya khatam hone wala hai', 'Bikri ki raftaar se pata chalta hai kaunsa saamaan kitne din chalega.');
      await open('stats');
      await show('section.hero', 'Din, hafta, mahina', 'Ghante ke hisaab se bikri, aur cash, UPI, udhaar ka bantwara.');
    },
  },
];

const readMs = (text) => Math.max(2200, text.split(/\s+/).length * 320);

export function GuidedTour({ app, onEnd }) {
  const latest = useRef(app);
  latest.current = app;
  const [phase, setPhase] = useState('intro'); // intro → play → done
  const [chapter, setChapter] = useState(0);
  const [beat, setBeat] = useState(null); // { title, body }
  const [paused, setPaused] = useState(false);
  const [box, setBox] = useState(null); // spotlight rectangle
  const lit = useRef(null);
  const card = useRef(null);
  const run = useRef({ paused: false, jump: null, quit: false });

  // The spotlight follows the lit element while the page scrolls or animates.
  useEffect(() => {
    let frame;
    const follow = () => {
      const el = lit.current;
      const r = el?.isConnected ? el.getBoundingClientRect() : null;
      setBox((b) => {
        if (!r?.width) return b && null;
        const n = [r.left, r.top, r.width, r.height].map(Math.round);
        return b && b.every((v, k) => v === n[k]) ? b : n;
      });
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, []);

  // Focus moves into the card at every step, so keyboard and screen-reader users land on it.
  useEffect(() => { card.current?.focus({ preventScroll: true }); }, [phase, chapter, beat]);

  const finish = async (end) => {
    run.current.quit = true;
    stopSpeaking(); lit.current = null;
    tour.id = null; tour.say = null;
    const a = latest.current;
    a.closeTalk(); a.closeSheet();
    await a.refresh();
    a.go(end === 'settings' ? 'settings' : 'home');
    onEnd();
  };

  const start = () => {
    const r = run.current;
    r.quit = false; r.jump = null; r.paused = false;
    const app = () => latest.current;
    const halt = () => { if (r.quit || r.jump !== null) throw new Error('jump'); };
    const sleep = async (ms) => { // paused time does not count
      for (let t = 0; t < ms;) { halt(); await new Promise((res) => setTimeout(res, 100)); if (!r.paused) t += 100; }
      halt();
    };
    const until = async (ok, ms = 8000) => { for (let t = 0; t < ms && !ok(); t += 100) await sleep(100); };
    const find = (spec) => {
      const [sel, text] = Array.isArray(spec) ? spec : [spec];
      return [...document.querySelectorAll(sel)].find((el) => el.getClientRects().length && (!text || el.textContent.includes(text)));
    };
    const show = async (spec, title, body) => {
      if (spec) { await until(() => find(spec), 3000); lit.current = find(spec) || null; lit.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } else lit.current = null;
      setBeat({ title, body });
      if (!app().muted) say(`${title}. ${body}`, { lang: 'hi-IN', useSarvam: !!app().config?.speech?.sarvam });
      await sleep(400);
      await until(() => !isSpeaking() && !r.paused, 20000);
      await sleep(readMs(body) / 2);
    };
    const open = async (tab) => { lit.current = null; app().go(tab); await sleep(900); };
    const view = async (name, params) => { lit.current = null; app().go(name, params); await sleep(900); };
    const press = async (spec, act) => { await until(() => find(spec), 3000); act(app()); lit.current = null; await sleep(1800); app().closeTalk(); };
    const listen = async (words) => {
      lit.current = null;
      await until(() => app().mic === 'idle');
      tour.say = words;
      app().onMic();
      await until(() => app().mic !== 'idle', 2000);
      await until(() => app().mic === 'idle', 15000);
      await until(() => !isSpeaking(), 15000);
      await sleep(600);
    };
    const ramesh = () => app().data.customers.find((c) => c.name === 'Ramesh Sharma')?.id;
    const tools = { show, open, view, listen, press, ramesh };
    const clean = () => { stopSpeaking(); lit.current = null; tour.say = null; app().closeTalk(); app().closeSheet(); window.scrollTo(0, 0); };

    setPhase('play');
    (async () => {
      tour.id = Math.random().toString(36).slice(2, 14).padEnd(12, '0');
      await app().refresh();
      let i = 0;
      while (i < CHAPTERS.length && !r.quit) {
        setChapter(i); setBeat(null);
        try { await CHAPTERS[i].play(tools); i += 1; } catch {
          if (r.quit) return;
          i = Math.min(Math.max(r.jump, 0), CHAPTERS.length);
        }
        r.jump = null;
        clean();
      }
      if (!r.quit) setPhase('done');
    })();
  };

  const jump = (n) => { run.current.jump = n; run.current.paused = false; setPaused(false); stopSpeaking(); };
  const pause = (on) => { run.current.paused = on; setPaused(on); if (on) stopSpeaking(); };

  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); finish('settings'); }
      if (phase !== 'play') return;
      if (e.key === 'ArrowRight') jump(chapter + 1);
      if (e.key === 'ArrowLeft' && chapter > 0) jump(chapter - 1);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });
  useEffect(() => () => { run.current.quit = true; tour.id = null; tour.say = null; stopSpeaking(); }, []);

  const pad = 8;
  const low = box && box[1] + box[3] / 2 > window.innerHeight * 0.5;
  const btn = 'rounded-full border-0 px-4 py-2.5 text-meta font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime';

  if (phase !== 'play') {
    const intro = phase === 'intro';
    return (
      <div className="fixed inset-0 z-[70] mx-auto flex max-w-[480px] items-end bg-[rgba(15,31,23,.55)] p-4">
        <div ref={card} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="tour-h" className="w-full rounded-[24px] bg-white p-5 outline-none">
          <div className="text-micro font-semibold text-sub">{intro ? 'Guided tour · 2 minute' : 'Tour poora hua'}</div>
          <h2 id="tour-h" className="mt-1.5 text-title font-semibold text-ink">{intro ? 'Munshi ko do minute mein dekhiye' : 'Ab aapki baari'}</h2>
          <p className="mt-1.5 text-meta leading-snug text-sub">{intro
            ? 'Asli app, sample dukaan. Aapki apni entries ko kuch nahi hoga.'
            : 'Mic dabaiye aur apni pehli sale boliye. Munshi likhega.'}</p>
          <ol className="mt-4 grid grid-cols-2 gap-2">
            {CHAPTERS.map((c, n) => (
              <li key={c.title} className="flex items-center gap-2 rounded-[14px] bg-paper px-3 py-2.5 text-meta font-semibold text-ink">
                <span className={`grid size-6 shrink-0 place-items-center rounded-full text-micro ${intro ? 'bg-white text-forest' : 'bg-lime text-forest'}`}>{intro ? n + 1 : '✓'}</span>{c.title}
              </li>
            ))}
          </ol>
          <div className="mt-5 flex gap-2">
            <button type="button" onClick={() => finish('settings')} className={`${btn} bg-paper text-ink`}>{intro ? 'Baad mein' : 'Band karein'}</button>
            <button type="button" onClick={() => { if (intro) start(); else setPhase('intro'); }} className={`${btn} flex-1 bg-forest text-white`}>{intro ? 'Tour shuru karein' : 'Phir se dekhein'}</button>
          </div>
          {!intro && <button type="button" onClick={() => finish('home')} className={`${btn} mt-2 w-full bg-lime text-forest`}>Apni dukaan kholiye</button>}
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Taps on the app pause the tour instead of breaking it; the app stays visible. */}
      <div aria-hidden="true" className="fixed inset-0 z-[64]" onPointerDown={() => pause(true)} />
      {box && <div aria-hidden="true" className="pointer-events-none fixed z-[65] rounded-[22px] ring-2 ring-lime motion-safe:transition-all motion-safe:duration-300"
        style={{ left: box[0] - pad, top: box[1] - pad, width: box[2] + pad * 2, height: box[3] + pad * 2, boxShadow: '0 0 0 200vmax rgba(15,31,23,.5)' }} />}
      <div ref={card} tabIndex={-1} role="dialog" aria-modal="false" aria-labelledby="tour-t" aria-describedby="tour-b"
        className={`fixed inset-x-3 z-[70] mx-auto max-w-[456px] rounded-[22px] bg-white p-4 shadow-card outline-none ${low ? 'top-3' : 'bottom-3'}`}>
        <div className="flex items-center gap-2">
          <span className="text-micro font-semibold text-sub">{chapter + 1}/{CHAPTERS.length} · {CHAPTERS[chapter].title}</span>
          <button type="button" aria-label={paused ? 'Tour jaari rakhein' : 'Tour rokein'} onClick={() => pause(!paused)} className="ml-auto grid size-9 place-items-center rounded-full border-0 bg-paper text-ink focus-visible:outline-2 focus-visible:outline-lime">
            <span aria-hidden="true" className="text-meta font-bold">{paused ? '▶' : 'II'}</span>
          </button>
          <button type="button" aria-label="Tour band karein" onClick={() => finish('settings')} className="grid size-9 place-items-center rounded-full border-0 bg-paper text-ink focus-visible:outline-2 focus-visible:outline-lime">
            <span aria-hidden="true" className="text-amount leading-none">×</span>
          </button>
        </div>
        <div aria-live="polite">
          <h2 id="tour-t" className="mt-2 text-row font-semibold text-ink">{beat?.title || CHAPTERS[chapter].title}</h2>
          <p id="tour-b" className="mt-1 min-h-[2.6em] text-meta leading-snug text-sub">{paused ? 'Ruka hua. Jaari rakhne ke liye ▶ dabaiye.' : beat?.body || ''}</p>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <div className="flex flex-1 gap-1" aria-hidden="true">
            {CHAPTERS.map((c, n) => <span key={c.title} className={`h-1.5 flex-1 rounded-full ${n < chapter ? 'bg-forest' : n === chapter ? 'bg-lime' : 'bg-ink/10'}`} />)}
          </div>
          <button type="button" disabled={chapter === 0} onClick={() => jump(chapter - 1)} className={`${btn} bg-paper text-ink disabled:opacity-40`}>Peeche</button>
          <button type="button" onClick={() => jump(chapter + 1)} className={`${btn} bg-forest text-white`}>{chapter === CHAPTERS.length - 1 ? 'Khatam' : 'Aage'}</button>
        </div>
      </div>
    </>
  );
}
