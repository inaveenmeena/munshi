import { useEffect, useRef, useState } from 'react';
import { rid, store } from '../lib.js';
import { say } from '../voice.js';

export function useSession({ lang, muted, bump, talk, t, showToast, feed, shopData }) {
  const { config, data } = shopData;

  const [mic, setMic] = useState('idle');
  const [live, setLive] = useState('');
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
  function speak(textObj, { force = false } = {}) {
    talk.current.line = textObj;
    bump();
    if (muted && !force) return; // a tap on "Hear it" is an explicit ask, so it speaks even when replies are muted
    const text = typeof textObj === 'string' ? textObj : (lang === 'en' || lang === 'ta' ? textObj.en : textObj.hi || textObj.hinglish);
    if (text) say(text, { lang: lang === 'en' || lang === 'ta' ? 'en-IN' : 'hi-IN', useSarvam: !!config?.speech?.sarvam });
  }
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
      return { id: rid(), name: product?.name || name, product, quantity, unit: unit || product?.unit || null, amount: r != null ? Math.round(quantity * r * 100) / 100 : null, said };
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

  return { mic, setMic, live, setLive, ctx, listener, closeTimer, turnGen, counterOn, setCounter, tapStop, setTapStop, counter, speak, cards, unresolved, pending, openTalk, demoBill, beginTurn, closeTalk, remember, addBot };
}
