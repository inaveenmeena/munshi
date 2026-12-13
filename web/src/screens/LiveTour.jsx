import { useEffect, useRef, useState } from 'react';
import { tour } from '../lib.js';
import { isSpeaking } from '../voice.js';

// Settings → Live demo. Plays one shop day through the real app: the same screens, the real
// Samajh and ledger, with set sentences in place of the microphone. Everything it saves goes to
// a private sample shop on the server (see x-munshi-tour in server/index.js), never to this book.
// Each pause is long enough to read the screen; `look` also waits for Munshi to finish speaking.
const STEPS = [
  { title: 'Dukaan', run: async ({ app, look }) => { app.go('home'); await look(4500); } },
  { title: 'Sale', run: async ({ hear, look }) => { await hear('do kilo cheeni aur teen Maggi'); await look(4000); } },
  { title: 'Chhoota saamaan', run: async ({ hear, look }) => { await hear('aur ek Parle-G bhi'); await look(4000); } },
  { title: 'Udhaar', run: async ({ app, hear, look }) => {
    await hear('Ramesh ke khate mein likh do');
    await look(4000);
    app.lodgeBill();
    await look(5000); // the saved screen, then back to the shop
    app.closeTalk();
  } },
  { title: 'Khata', run: async ({ app, look, ramesh }) => {
    app.go('khata'); await look(4500);
    app.go('customer', { id: ramesh() }); await look(5500);
  } },
  { title: 'Paise aaye', run: async ({ app, hear, look }) => {
    await hear('Ramesh ne sau rupaye wapas diye');
    await look(5000);
    app.closeTalk();
    await look(4500); // his khata, ₹100 less
  } },
  { title: 'Maal', run: async ({ app, look }) => { app.go('stock'); await look(5500); } },
  { title: 'Order', run: async ({ app, look, click }) => {
    app.go('order'); await look(5000);
    await click('[data-tour="order"]'); await look(3500);
    await click('[role="dialog"] button', 'Gupta Wholesale'); await look(5000);
  } },
];

export function LiveTour({ app, onEnd }) {
  const latest = useRef(app);
  latest.current = app;
  const [step, setStep] = useState(0);
  const stopped = useRef(false);

  useEffect(() => {
    const live = () => latest.current;
    const check = () => { if (stopped.current) throw new Error('stopped'); };
    const tick = () => new Promise((res) => setTimeout(res, 100));
    const wait = async (ms) => { for (let t = 0; t < ms; t += 100) { check(); await tick(); } check(); };
    const until = async (ok, ms) => { for (let t = 0; t < ms && !ok(); t += 100) { check(); await tick(); } check(); };
    const look = async (ms) => { await until(() => !isSpeaking(), 15000); await wait(ms); };
    const hear = async (words) => {
      await until(() => live().mic === 'idle', 5000);
      tour.say = words;
      live().onMic();
      await until(() => live().mic !== 'idle', 2000);
      await until(() => live().mic === 'idle', 15000);
    };
    const find = (sel, text) => [...document.querySelectorAll(sel)].find((el) => !text || el.textContent.includes(text));
    const click = async (sel, text) => { await until(() => find(sel, text), 5000); find(sel, text)?.click(); };
    const ramesh = () => live().data.customers.find((c) => c.name === 'Ramesh Sharma')?.id;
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
          await STEPS[i].run({ app: proxy, look, hear, click, ramesh });
        }
      } catch { /* stopped */ }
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
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] mx-auto h-1 max-w-[480px] bg-ink/10">
      <div className="h-full bg-lime transition-[width] duration-700" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
      <span role="status" className="sr-only">Live demo {step + 1}/{STEPS.length}: {STEPS[step].title}. Kahin bhi dabaiye, demo ruk jaayega.</span>
    </div>
  );
}
