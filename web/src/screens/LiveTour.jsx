import { useEffect, useRef, useState } from 'react';
import { tour } from '../lib.js';
import { isSpeaking } from '../voice.js';

// Settings → Live demo. Plays one shop day through the real app: the same screens, the real
// Samajh and ledger, with set sentences in place of the microphone. Everything it saves goes to
// a private sample shop on the server (see x-munshi-tour in server/index.js), never to this book.
// Walks the app the way a shopkeeper would: look around (scroll Home, Khata, Maal), ring up a
// sale by voice, check Hisaab, then ask Munshi two questions. `look` waits for Munshi to finish speaking.
const STEPS = [
  { title: 'Dukaan', run: async ({ app, look, scroll }) => {
    app.go('home'); await look(2500); await scroll(320); await look(1800); await scroll(320); await look(1800); await scroll(-9999); await look(1000);
  } },
  { title: 'Khata', run: async ({ look, scroll, tab }) => {
    await tab('khata'); await look(2200); await scroll(380); await look(2000); await scroll(380); await look(1800);
  } },
  { title: 'Ghar', run: async ({ look, tab }) => { await tab('home'); await look(1800); } },
  { title: 'Maal', run: async ({ look, scroll, tab }) => {
    await tab('stock'); await look(2200); await scroll(380); await look(2000); await scroll(380); await look(1800);
  } },
  { title: 'Sale', run: async ({ app, look, tab, hear, tap }) => {
    await tab('home'); await look(1500);
    await hear('do kilo cheeni aur teen Maggi'); await look(3000);
    await hear('aur ek Parle-G bhi'); await look(3000);
    await tap('button', 'Bill likhein', () => app.lodgeBill()); await look(3500);
    app.closeTalk(); await look(1200);
  } },
  { title: 'Hisaab', run: async ({ look, scroll, tab }) => {
    await tab('stats'); await look(2500); await scroll(380); await look(2000); await scroll(380); await look(2000); await scroll(-9999); await look(1000);
  } },
  { title: 'Sawaal', run: async ({ app, look, hear }) => {
    await hear('Sabse zyada udhaar kiska hai?'); await look(4000);
    await hear('Pichle hafte sabse zyada bikri kis din hui?'); await look(4500);
    app.closeTalk();
  } },
];

export function LiveTour({ app, onEnd }) {
  const latest = useRef(app);
  latest.current = app;
  const [step, setStep] = useState(0);
  const [finger, setFinger] = useState(null);
  const stopped = useRef(false);

  useEffect(() => {
    const live = () => latest.current;
    const check = () => { if (stopped.current) throw new Error('stopped'); };
    const tick = () => new Promise((res) => setTimeout(res, 100));
    const wait = async (ms) => { for (let t = 0; t < ms; t += 100) { check(); await tick(); } check(); };
    const until = async (ok, ms) => { for (let t = 0; t < ms && !ok(); t += 100) { check(); await tick(); } check(); };
    const look = async (ms) => { await until(() => !isSpeaking(), 15000); await wait(ms); };
    const find = (sel, text) => [...document.querySelectorAll(sel)].find((el) => el.getClientRects().length && (!text || el.textContent.includes(text)));
    // A finger dot glides to what is tapped, so the viewer sees where the tap happens.
    const point = async (el) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      setFinger({ x: r.left + r.width / 2, y: r.top + r.height / 2, down: false }); await wait(650);
      setFinger((f) => f && { ...f, down: true }); await wait(180);
    };
    const lift = async () => { setFinger((f) => f && { ...f, down: false }); await wait(400); setFinger(null); };
    const tap = async (sel, text, act) => { await until(() => find(sel, text), 4000); const el = find(sel, text); await point(el); if (act) act(); else el?.click(); await lift(); };
    const label = { home: 'Ghar', khata: 'Khata', stock: 'Maal', stats: 'Hisaab' };
    const tab = (key) => tap('nav button', label[key], () => live().go(key));
    const scroll = async (dy) => { window.scrollTo({ top: dy < 0 ? 0 : window.scrollY + dy, behavior: 'smooth' }); await wait(900); };
    const micButton = () => find('button', 'Phir bolein') || (!live().talk?.open && find('nav button[data-state]'));
    const hear = async (words) => {
      await until(() => live().mic === 'idle', 5000);
      tour.say = words;
      await point(micButton());
      live().onMic();
      await lift();
      await until(() => live().mic !== 'idle', 2000);
      await until(() => live().mic === 'idle', 15000);
    };
    const proxy = new Proxy({}, { get: (_, k) => live()[k] }); // steps always see the latest app

    // Any tap hands the shop back: the demo stops where it is.
    const stop = () => { stopped.current = true; };
    document.addEventListener('pointerdown', stop, true);
    (async () => {
      tour.id = Math.random().toString(36).slice(2, 14).padEnd(12, '0');
      try {
        live().closeTalk(); live().closeSheet();
        await live().refresh();
        for (let i = 0; i < STEPS.length; i++) {
          check(); setStep(i);
          await STEPS[i].run({ app: proxy, look, hear, tap, tab, scroll });
        }
      } catch { /* stopped */ }
      setFinger(null);
      tour.id = null; tour.say = null;
      const a = live();
      a.closeTalk(); a.closeSheet();
      await a.refresh();
      a.go('settings');
      a.showToast(a.L({ en: 'Demo over. Your own shop is back.', hi: 'डेमो खत्म। आपकी दुकान वापस।', hinglish: 'Demo khatam. Aapki dukaan wapas.' }));
      onEnd();
    })();
    return () => { stopped.current = true; document.removeEventListener('pointerdown', stop, true); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A thin line along the top shows how far the demo is; it covers nothing.
  return (
    <>
    {finger && <span aria-hidden="true" className="pointer-events-none fixed z-[70] size-11 rounded-full border-2 border-white bg-ink/30 shadow-card transition-[left,top,transform] duration-500 ease-out"
      style={{ left: finger.x, top: finger.y, transform: `translate(-50%,-50%) scale(${finger.down ? 0.8 : 1})` }} />}
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] mx-auto h-1 max-w-[480px] bg-ink/10">
      <div className="h-full bg-lime transition-[width] duration-700" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
      <span role="status" className="sr-only">Live demo {step + 1}/{STEPS.length}: {STEPS[step].title}. Kahin bhi dabaiye, demo ruk jaayega.</span>
    </div>
    </>
  );
}
