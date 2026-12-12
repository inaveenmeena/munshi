// The voice screen. Three moments, one overlay:
//   listening  dark green, the orb, live words           (design: LISTEN)
//   review     light, slips; Munshi asks only what is unclear (design: REVIEW + PAY, UDHAAR PICK)
//   done       the saved sale, big, with Undo and Next sale    (design: DONE)
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { X, Microphone, ArrowRight, Keyboard, PaperPlaneRight, SpeakerHigh, CaretRight, Info, ArrowsClockwise, Warning, UserPlus, MagnifyingGlass, Check, PencilSimple, ArrowCounterClockwise, Question, Trash, Plus, Minus, WarningCircle, Pause } from '@phosphor-icons/react';
import { UNITS, UNIT_LIST, readNum, show, startLine, change, stepQty, changeUnit, finish } from './lineMath.js';
import { TYPE, CATEGORY, tr } from './i18n.js';
import { inr, inrR, istToday, shortDate, billNo, editPayload } from './lib.js';
import { blockers, dropIssues, answerAmount, priceLine } from './App.jsx';
import { PM, KIND, kindOf, R, cx, Logo, Bars, Orb, CheckBurst, Avatar, PrimaryButton, CircleButton, BigMoney } from './ui.jsx';

const ENTRY_TYPES = ['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase'];
// "Ramesh 300": the two answers, said the way a shopkeeper says them
const PERSON_TYPE = {
  credit_sale: { en: 'Gave udhaar', hi: 'उधार दिया', hinglish: 'Udhaar diya', ta: 'கடன் கொடுத்தது' },
  collection: { en: 'Got paid', hi: 'पैसे आए', hinglish: 'Paise aaye', ta: 'பணம் வந்தது' },
};

export function Talk({ app }) {
  const { t, L, talk, closeTalk } = app;
  const [typing, setTyping] = useState(false);
  const feed = talk.feed;
  const cards = feed.filter((f) => f.kind === 'card');
  const listening = app.mic === 'listening';
  const busy = app.mic === 'processing' || cards.some((c) => c.state === 'saving');
  const unresolved = cards.some((c) => ['pending', 'failed', 'saving'].includes(c.state));
  const saved = cards.filter((c) => c.state === 'saved' || c.state === 'queued');
  const talkItems = feed.filter((f) => f.kind === 'answer' || f.kind === 'bot');
  const close = () => closeTalk(); // closeTalk also drops anything still being heard

  // Done: everything said was written, nothing to ask, nothing to read out.
  // a notice (mic blocked, nothing heard) does not take the open bill off the screen; it shows above the panel
  const billOpen = app.bill?.lines.length > 0 || app.hearing.length > 0;
  // an open bill keeps the voice screen: recording it, then checking it, until it is saved. A
  // question or answer Munshi gives meanwhile shows above the bill instead of taking it away.
  const reply = billOpen && ['bot', 'answer'].includes(feed[feed.length - 1]?.kind) ? feed[feed.length - 1] : null;
  const said = (f) => { const x = f.kind === 'answer' ? f.answer?.text : f.text; return typeof x === 'string' ? x : L(x || {}); };
  if (billOpen && !unresolved) return <Listening app={app} typing={typing || !!(reply?.error && !reply.retry)} setTyping={setTyping} onClose={close} busy={busy} note={reply ? said(reply) : null} noteAsk={!!reply && !reply.error} />;
  if (!listening && !busy && !unresolved && saved.length && !talkItems.length) return <Done app={app} saved={saved} onClose={close} />;
  // Mic blocked or no speech engine: stay on the listening screen, open for typing, with the reason.
  const onlyErrors = feed.length > 0 && feed.every((f) => f.kind === 'bot' && f.error && !f.retry);
  // Dark listening screen while hearing / thinking, and before anything was said.
  if (listening || busy || onlyErrors || !feed.some((f) => f.kind !== 'user')) return <Listening app={app} typing={typing || onlyErrors} setTyping={setTyping} onClose={close} busy={busy} note={onlyErrors ? L(feed[feed.length - 1].text) : null} />;
  return <Review app={app} onClose={close} />;
}

// ------------------------------------------------------------------ listening
function Listening({ app, typing, setTyping, onClose, busy, note, noteAsk }) {
  const { t, L } = app;
  const [text, setText] = useState('');
  const listening = app.mic === 'listening';
  const last = [...app.talk.feed].reverse().find((f) => f.kind === 'user');
  // a sale is one bill: it shows from the first words heard
  const bill = app.bill || (app.hearing.length ? { lines: [], mode: 'cash', modeSaid: false } : null);
  // tap to record, tap to stop: once stopped, the bill is theirs to check, change and save
  const reviewing = !!app.bill && !listening && !busy;
  const words = listening ? app.live : last?.text || '';
  const log = app.counterLog || [];
  const [editing, setEditing] = useState(false);
  const label = listening ? L({ en: 'Listening', hi: 'सुन रहा हूँ', hinglish: 'Sun raha hoon', ta: 'கேட்கிறேன்' }) : busy ? t('writing')
    : L({ en: 'Tap the mic and say the sale', hi: 'माइक दबाइए और बिक्री बोलिए', hinglish: 'Mic dabaiye aur sale boliye' });
  const send = () => { if (text.trim()) { app.handleUtterance(text.trim(), 'typed'); setText(''); setTyping(false); } };
  // the white panel: before a bill, and while recording one (its button is "done"); in review
  // everything lives in the bill card, so it shows only to type a sentence or to say what went wrong
  const panel = !editing && (!bill || !reviewing || typing || !!note);
  // remember where the big orb is, so it can travel up into the strip when the bill opens
  const bigOrb = useRef(null);
  // while they speak the bill grows downwards: keep its newest line in view
  const scroller = useRef(null);
  const lineCount = (app.bill?.lines.length || 0) + app.hearing.length;
  useEffect(() => {
    const el = scroller.current;
    if (!el || !listening || editing) return;
    // a new row prints in by growing, so follow it down for as long as it grows
    let raf; const end = performance.now() + 800;
    const pin = () => { el.scrollTop = el.scrollHeight; if (performance.now() < end) raf = requestAnimationFrame(pin); };
    pin();
    return () => cancelAnimationFrame(raf);
  }, [lineCount, listening, editing]);
  useLayoutEffect(() => { if (!bill && bigOrb.current) orbFrom = bigOrb.current.getBoundingClientRect(); });
  // opened from the nav mic: the dark stage opens out of the mic as a circle, and the mic itself
  // grows up into the orb, so Home and the sale read as one surface, not a page swap
  const stage = useRef(null);
  useLayoutEffect(() => {
    const from = launchFrom; launchFrom = null;
    const el = stage.current;
    if (!from || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.getAnimations().forEach((a) => a.cancel()); // the plain fade-in is for other ways in
    const box = el.getBoundingClientRect();
    const x = from.left + from.width / 2 - box.left; const y = from.top + from.height / 2 - box.top;
    el.animate([{ clipPath: `circle(${from.width / 2}px at ${x}px ${y}px)` }, { clipPath: `circle(${Math.hypot(Math.max(x, box.width - x), y) + 40}px at ${x}px ${y}px)` }], { duration: 620, easing: easeOut });
    const orb = bigOrb.current;
    if (orb) {
      const to = orb.getBoundingClientRect();
      // the mic ball is the orb's lime core (116 of its 200 px), so it starts at the ball's size
      orb.animate([{ transform: `translate(${from.left + from.width / 2 - (to.left + to.width / 2)}px, ${from.top + from.height / 2 - (to.top + to.height / 2)}px) scale(${from.width / 116})` }, { transform: 'none' }], { duration: 720, easing: easeOut });
    }
    el.querySelectorAll('[data-rise]').forEach((n, i) => n.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: 260 + i * 70, easing: easeOut, fill: 'backwards' }));
  }, []);
  // closing runs the opening backwards: the stage folds back into the nav mic, the orb with it
  const closing = useRef(false);
  const close = () => {
    const ball = document.querySelector('nav .mic-ball');
    const el = stage.current;
    if (closing.current) return;
    if (!ball || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) { onClose(); return; }
    closing.current = true;
    const to = ball.getBoundingClientRect(); const box = el.getBoundingClientRect();
    const x = to.left + to.width / 2 - box.left; const y = to.top + to.height / 2 - box.top;
    const easeIn = 'cubic-bezier(.7, 0, .84, 0)'; // speeds up into the mic, the mirror of the opening
    const fold = el.animate([{ clipPath: `circle(${Math.hypot(Math.max(x, box.width - x), y) + 40}px at ${x}px ${y}px)` }, { clipPath: `circle(${to.width / 2}px at ${x}px ${y}px)` }], { duration: 440, easing: easeIn, fill: 'forwards' });
    const orb = bigOrb.current;
    if (orb) {
      const o = orb.getBoundingClientRect();
      orb.animate([{ transform: 'none' }, { transform: `translate(${to.left + to.width / 2 - (o.left + o.width / 2)}px, ${to.top + to.height / 2 - (o.top + o.height / 2)}px) scale(${to.width / 116})` }], { duration: 440, easing: easeIn, fill: 'forwards' });
    }
    el.querySelectorAll('[data-rise]').forEach((n) => n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }));
    fold.onfinish = onClose;
    fold.oncancel = onClose;
  };
  return (
    <div ref={stage} role="dialog" aria-modal="true" aria-label="Munshi" className="night fixed inset-0 z-40 mx-auto flex max-w-[480px] animate-fade flex-col" style={{ '--glow-y': bill ? '14%' : '40%' }}>
      <div className="flex items-center justify-between px-5 pt-[max(16px,env(safe-area-inset-top))]">
        <span data-rise><CircleButton dark label={t('close')} onClick={close}><X weight="bold" /></CircleButton></span>
        <span data-rise><Logo white className="h-5" /></span>
        <span className="w-11" />
      </div>
      {bill ? (
        <LiveStrip app={app} bill={bill} listening={listening} busy={busy} reviewing={reviewing} />
      ) : (
        <div className={cx('flex flex-col items-center', log.length ? 'pt-[22px]' : 'flex-1 justify-center pb-6')}>
          <div className="flex flex-col items-center gap-4">
            <button ref={bigOrb} type="button" onClick={app.onMic} aria-label={listening ? t('stop') : t('tapToSpeak')} className="rounded-full border-0 bg-transparent p-0">
              <Orb on={listening || busy} size={200}><Bars live={listening} color="var(--color-lime)" /></Orb>
            </button>
            <span data-rise className="flex items-center gap-1.5 text-[0.9375rem] font-semibold tracking-[.02em] text-lime" aria-live="polite">
              {(listening || busy) && <span className="size-1.5 rounded-full bg-lime" style={{ animation: 'm-blink 1.2s infinite' }} />}{label}
            </span>
          </div>
          <p data-rise className={cx('m-0 max-w-[22ch] px-7 pt-5 text-center text-[1.5rem] leading-[1.35] font-semibold tracking-[-.015em] text-balance', log.length ? 'min-h-[64px]' : 'min-h-[100px]')} aria-live="polite">
            {words ? `“${words}”` : log.length ? null : <span className="text-white/55">{app.stockMode
              ? L({ en: '“Maggi 20, cheeni khatam”', hi: '“मैगी 20, चीनी खत्म”', hinglish: '“Maggi 20, cheeni khatam”' })
              : L({ en: '“2 kilo cheeni, 1 Maggi, 110 rupaye, UPI”', hi: '“2 किलो चीनी, 1 मैगी, 110 रुपये, UPI”', hinglish: '“2 kilo cheeni, 1 Maggi, 110 rupaye, UPI”' })}</span>}
            {listening && <span className="ml-1 inline-block h-[26px] w-0.5 bg-lime align-[-4px]" style={{ animation: 'm-blink 1s infinite' }} />}
          </p>
        </div>
      )}
      {(bill || log.length > 0) && (
        // the bill scrolls on its own between the strip and the bottom, however long it gets
        <div ref={scroller} className={cx('mx-3 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain rounded-[28px] [scrollbar-width:none]', panel ? 'mb-3' : 'mb-[max(12px,env(safe-area-inset-bottom))]')}>
          {bill && <BillDraft app={app} bill={bill} reviewing={reviewing} onEditing={setEditing} />}
          {log.length > 0 && <CounterLog app={app} log={log} />}
        </div>
      )}
      {panel && (
      // the same floating dark pill as Home's nav, so the bar under the thumb never changes shape
      <div className="mx-5 mb-[max(20px,env(safe-area-inset-bottom))] flex shrink-0 flex-col gap-2.5">
        {note && <p role="alert" className={cx('m-0 flex items-start gap-2 rounded-[22px] px-4 py-3 text-[0.9375rem] font-semibold shadow-nav', noteAsk ? 'bg-warn-tint text-warn-ink' : 'bg-err-tint text-err')}><Warning weight="duotone" className="mt-0.5 shrink-0" />{note}</p>}
        {(typing || !(bill && reviewing)) && (
          <div data-rise className="flex h-[72px] items-center gap-2 rounded-full bg-[rgba(15,31,23,.94)] p-[7px] shadow-nav ring-1 ring-white/[.06] backdrop-blur-[16px]">
            {typing ? (
              <>
                <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder={t('typeInstead')} aria-label={t('typeInstead')} enterKeyHint="send"
                  className="h-[58px] min-w-0 flex-1 rounded-full border-0 bg-white/[.08] px-5 text-[1rem] text-white outline-none placeholder:text-white/55 focus-visible:outline-2 focus-visible:outline-lime" />
                <button type="button" onClick={send} aria-label={t('send')} className="mic-ball press grid size-[58px] shrink-0 place-items-center rounded-full border-0 text-[1.25rem] text-forest"><PaperPlaneRight weight="fill" /></button>
              </>
            ) : (
              <>
                {!bill && (
                  <button type="button" onClick={() => { if (listening) app.onMic(); setTyping(true); }} className="press flex h-[58px] shrink-0 items-center gap-2 rounded-full border-0 bg-white/[.08] px-5 text-[0.9375rem] font-semibold text-white/85">
                    <Keyboard weight="duotone" className="text-[1.25rem]" />{L({ en: 'Type', hi: 'लिखें', hinglish: 'Likhein' })}
                  </button>
                )}
                <PrimaryButton tone="lime" onClick={app.onMic} disabled={busy} className="mic-ball min-w-0 flex-1 disabled:bg-white/10 disabled:text-white/60">
                  {listening ? <><Check weight="bold" />{L({ en: 'Done', hi: 'हो गया', hinglish: 'Ho gaya' })}</> : busy ? t('writing') : <><Microphone weight="fill" />{t('tapToSpeak')}</>}
                </PrimaryButton>
              </>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ the open bill
/** A number that rolls to its new value (the bill total as lines land); instant with reduced motion. */
function useRolling(target, ms = 420, start) {
  const [shown, setShown] = useState(start ?? target);
  const from = useRef(start ?? target);
  useEffect(() => {
    const start = from.current;
    if (start === target || matchMedia('(prefers-reduced-motion: reduce)').matches) { from.current = target; setShown(target); return undefined; }
    const t0 = performance.now();
    let raf;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      const v = start + (target - start) * (1 - (1 - k) ** 4);
      from.current = v;
      setShown(k === 1 ? target : Math.round(v));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    // frames stop in a hidden tab: the right number still lands
    const done = setTimeout(() => { cancelAnimationFrame(raf); from.current = target; setShown(target); }, ms + 80);
    return () => { cancelAnimationFrame(raf); clearTimeout(done); };
  }, [target, ms]);
  return shown;
}

// where the orb was last seen (the big one, or the mic that started recording): the strip orb
// flies in from there, so it reads as one orb moving, not one vanishing and another appearing
let orbFrom = null;
// the nav mic that opened the voice screen: the stage opens out of it
let launchFrom = null;
export function launchFromMic(el) { launchFrom = el?.getBoundingClientRect() || null; }
const easeOut = 'cubic-bezier(.16, 1, .3, 1)';

/** The orb, small, at the head of the live strip: it flies in from where it was last seen. */
function StripOrb({ on, listening }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current; const from = orbFrom; orbFrom = null;
    if (!el || !from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = el.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width})` }, { transform: 'none' }], { duration: 620, easing: easeOut });
  }, []);
  return (
    <span ref={ref} className="relative size-14 shrink-0" aria-hidden="true">
      {/* the same 200 px orb, scaled down, so its layers keep their shape */}
      <span className="pointer-events-none absolute top-[-72px] left-[-72px] scale-[.28]"><Orb on={on} size={200}><Bars live={listening} color="var(--color-lime)" /></Orb></span>
    </span>
  );
}

/**
 * The live strip of a voice sale: voice bars that move while Munshi listens, what it heard,
 * and the running total, big enough to read from across the counter. While recording, a tap
 * anywhere on it means "done".
 */
function LiveStrip({ app, bill, listening, busy, reviewing }) {
  const { L, t } = app;
  const last = [...app.talk.feed].reverse().find((f) => f.kind === 'user');
  const hearing = app.hearing || [];
  // the total counts up from nothing as the strip arrives, then rolls with every line
  const total = useRolling(app.billTotal(bill) + app.billTotal({ lines: hearing }), 420, 0);
  const count = bill.lines.length + hearing.length;
  const state = listening ? L({ en: 'Listening', hi: 'सुन रहा हूँ', hinglish: 'Sun raha hoon' })
    : busy ? L({ en: 'Writing it down', hi: 'लिख रहा हूँ', hinglish: 'Likh raha hoon' })
      : L({ en: 'Check it, then save', hi: 'देख लीजिए, फिर लिखिए', hinglish: 'Dekh lijiye, phir likhiye' });
  const heard = listening ? (app.live || L({ en: 'Say the next item…', hi: 'अगला सामान बोलिए…', hinglish: 'Agla samaan boliye…' }))
    : busy && last?.text ? `“${last.text}”` : ''; // in review the "just heard" card carries the words
  // Home's hero look (forest, lime ₹) in one compact row, so the bill keeps the room
  const inner = (
    <>
      <span className="hero-dots" />
      <StripOrb on={listening || busy} listening={listening} />
      <span className="relative flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5 truncate text-[0.8125rem] font-semibold whitespace-nowrap text-lime" aria-live="polite">
          {(listening || busy) && <span className="size-1.5 shrink-0 rounded-full bg-lime" style={{ animation: 'm-blink 1.2s infinite' }} />}{state}
        </span>
        {heard && (
          <span className={cx('line-clamp-2 text-[0.9375rem] leading-snug font-semibold', listening && app.live ? 'text-white' : 'text-white/80')} dir="auto">
            {heard}{listening && <span className="ml-0.5 inline-block h-[15px] w-0.5 bg-lime align-[-2px]" style={{ animation: 'm-blink 1s infinite' }} />}
          </span>
        )}
      </span>
      <span className="relative flex shrink-0 flex-col items-end">
        <span className="text-[0.8125rem] font-semibold text-white/80">{L({ en: 'Total', hi: 'टोटल', hinglish: 'Total' })} · {L({ en: `${count} ${count === 1 ? 'item' : 'items'}`, hi: `${count} सामान`, hinglish: `${count} items` })}</span>
        <BigMoney size={34}>{inrR(total).replace('₹', '')}</BigMoney>
      </span>
    </>
  );
  const cls = 'hero dock-in mx-3 mt-3 mb-3 flex shrink-0 items-center gap-3 rounded-[24px] px-3 py-3 text-left';
  return listening ? (
    <button type="button" onClick={app.onMic} aria-label={t('stop')} className={cx(cls, 'press border-0')}>{inner}</button>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/**
 * The bill being spoken: each sentence adds its items here. A price is fixed with a tap, one
 * way of paying covers the whole bill, and "Lodge bill" (below) writes it as one sale.
 */
function BillDraft({ app, bill, reviewing, onEditing }) {
  const { L } = app;
  const [edit, setEdit] = useState(null);
  useEffect(() => { onEditing?.(!!edit); }, [edit, onEditing]);
  useEffect(() => () => onEditing?.(false), [onEditing]);
  const open = (l) => setEdit(edit === l.id ? null : l.id);
  // a line typed in by hand: opens straight into its editor
  const addLine = () => {
    const l = { id: `m${Date.now()}`, name: '', product: null, quantity: 1, unit: null, amount: null, manual: true };
    app.editBill((b) => { b.lines.push(l); }, true);
    setEdit(l.id);
  };
  const name = (s) => String(s || '').split(' (')[0];
  // removing is one tap, so it can be taken back
  const remove = (l) => {
    const at = bill.lines.indexOf(l);
    setEdit(null);
    app.editBill((b) => { b.lines = b.lines.filter((x) => x !== l); });
    if (!l.manual) app.showToastUndo(L({ en: `${name(l.name)} removed`, hi: `${name(l.name)} हटाया`, hinglish: `${name(l.name)} hataya` }), () => app.editBill((b) => { b.lines.splice(Math.min(at, b.lines.length), 0, l); }, true));
  };
  const hearing = app.hearing || [];
  const unit = (l) => (l.unit ? L(UNIT_L[l.unit] || { en: l.unit, hi: l.unit, hinglish: l.unit }) : '');
  const rate = (l) => (l.amount != null && l.quantity > 0 ? Math.round((l.amount / l.quantity) * 100) / 100 : null);
  const math = (l) => (l.quantity != null ? `${show(l.quantity)} ${unit(l)}${rate(l) != null ? ` × ₹${show(rate(l))}` : ''}` : '');
  // ₹ small and quiet, the digits carry the weight: how money reads in a finance app
  const money = (v) => (
    <span className="num inline-flex items-baseline tabular-nums"><span className="mr-px text-[0.8125rem] font-semibold text-sub">₹</span>{inrR(v).replace('₹', '')}</span>
  );
  const products = app.data.products;
  const prod = (l) => products.find((p) => p.id === l.product?.id) || l.product;
  // a price Munshi actually knows for a line with none: this item's own, else the shop's item of
  // that name. No guesses: with nothing known, the row asks to be told or tapped.
  const known = (l) => {
    if (prod(l)?.price > 0) return prod(l).price;
    const words = name(l.name).toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    return products.find((p) => p.price > 0 && words.some((w) => p.name.toLowerCase().includes(w)))?.price ?? null;
  };
  const setRate = (l, r) => app.editBill(() => { l.amount = Math.round((l.quantity > 0 ? l.quantity : 1) * r * 100) / 100; l.check = false; });
  // − / + on a line, in place: the rate holds and the amount follows
  const step = (l, dir) => {
    const s = stepQty(startLine(l, prod(l)), dir);
    const done = finish(s);
    app.editBill(() => { delete l.items; if (done) Object.assign(l, done); else l.quantity = readNum(s.qty); l.check = false; });
  };

  // a render helper, not a component: rows keep their DOM (and animations) across renders
  const row = (l, heard, top, no) => {
    const nm = name(l.name);
    const flag = heard ? null : l.amount == null ? L({ en: 'Add price', hi: 'दाम डालें', hinglish: 'Daam daalein' }) : l.check ? L({ en: 'Check price', hi: 'दाम जाँचें', hinglish: 'Daam check karein' }) : null;
    const canStep = reviewing && !heard && l.quantity != null && !l.items;
    return (
      <div className={cx('flex items-center gap-2.5 rounded-[18px] py-2 pr-2 pl-2.5', heard && 'opacity-50', edit === l.id && 'bg-paper')}>
        <button type="button" disabled={heard || !reviewing} onClick={() => open(l)} aria-expanded={edit === l.id}
          aria-label={`${nm}${l.amount != null ? ` · ${inrR(l.amount)}` : ''}${flag ? ` · ${flag}` : ''} · ${L({ en: 'change', hi: 'बदलें', hinglish: 'badlein' })}`}
          className="press flex min-w-0 flex-1 items-center gap-2.5 border-0 bg-transparent p-0 text-left text-ink">
          {/* the line's number on the bill, as a shopkeeper writes it on a parchi */}
          {!top && <span aria-hidden="true" className="num w-5 shrink-0 text-right text-[0.9375rem] font-semibold text-sub">{no}.</span>}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-[1rem] font-semibold">{nm || L({ en: 'New item', hi: 'नया सामान', hinglish: 'Naya samaan' })}</span>
            {/* with the stepper beside it the count is already there: just the rate here */}
            <span className="num truncate text-[0.8125rem] text-sub">{canStep ? (rate(l) != null ? `₹${show(rate(l))} / ${unit(l)}` : L({ en: 'No price · say it or tap', hi: 'दाम नहीं · बोलिए या दबाइए', hinglish: 'Daam nahi · boliye ya dabaiye' })) : math(l)}</span>
          </span>
        </button>
        {canStep && (
          <span className="flex shrink-0 items-center rounded-full bg-paper">
            <button type="button" onClick={() => step(l, -1)} aria-label={L({ en: `Less ${nm}`, hi: `${nm} कम`, hinglish: `${nm} kam` })} className="press grid size-10 place-items-center rounded-full border-0 bg-transparent text-[0.875rem] text-ink"><Minus weight="bold" /></button>
            <span className="num min-w-[2rem] text-center text-[0.9375rem] font-bold">{show(l.quantity)}</span>
            <button type="button" onClick={() => step(l, 1)} aria-label={L({ en: `More ${nm}`, hi: `${nm} ज़्यादा`, hinglish: `${nm} zyada` })} className="press grid size-10 place-items-center rounded-full border-0 bg-transparent text-[0.875rem] text-ink"><Plus weight="bold" /></button>
          </span>
        )}
        <span className="min-w-[3.75rem] shrink-0 text-right">
          {l.amount != null
            ? <span key={`${l.id}-${l.amount}`} className={cx('bill-ink text-[1.0625rem] font-bold', l.check && 'text-warn-ink')}>{money(l.amount)}</span>
            : heard ? <span className="inline-block size-1.5 rounded-full bg-cash" style={{ animation: 'm-blink 1.2s infinite' }} aria-label={L({ en: 'listening', hi: 'सुन रहा हूँ', hinglish: 'sun raha hoon' })} />
              : <button type="button" disabled={!reviewing} onClick={() => setEdit(l.id)} aria-label={L({ en: `Type the price of ${nm}`, hi: `${nm} का दाम लिखें`, hinglish: `${nm} ka daam likhein` })}
                  className="press inline-flex h-10 items-center rounded-full border-0 bg-warn px-3 text-[1rem] font-extrabold text-ink">₹ ?</button>}
        </span>
      </div>
    );
  };
  // a line with no price (or one Munshi is not sure of) asks right under itself, so three
  // missing prices are three small questions in place, each answered with one tap
  const chip = 'press num h-9 rounded-full border-0 bg-white px-3.5 text-[0.875rem] font-bold text-ink shadow-[0_1px_2px_rgba(15,31,23,.08)]';
  const asking = (l, heard) => reviewing && !heard && edit !== l.id && (l.amount == null || l.check);
  const hint = (l) => l.check || known(l) != null; // a line under the row only when there is something to offer
  const ask = (l) => (
    <div className="flex flex-wrap items-center gap-1.5 px-2.5 pb-2.5" role="group" aria-label={l.amount == null ? L({ en: `Price for ${name(l.name)}`, hi: `${name(l.name)} का दाम`, hinglish: `${name(l.name)} ka daam` }) : L({ en: `Check ${name(l.name)}`, hi: `${name(l.name)} जाँचें`, hinglish: `${name(l.name)} check karein` })}>
      {l.amount == null ? (
        <button type="button" onClick={() => setRate(l, known(l))} className={chip}>₹{show(known(l))} {L({ en: 'last time', hi: 'पिछली बार', hinglish: 'pichhli baar' })}</button>
      ) : (
        <>
          <span className="mr-0.5 flex items-center gap-1 text-[0.8125rem] font-semibold text-warn-ink"><WarningCircle weight="fill" aria-hidden="true" />{L({ en: `₹${show(rate(l))} right?`, hi: `₹${show(rate(l))} सही?`, hinglish: `₹${show(rate(l))} sahi?` })}</span>
          <button type="button" onClick={() => app.editBill(() => { l.check = false; })} className={chip}>{L({ en: 'Yes', hi: 'हाँ', hinglish: 'Haan' })}</button>
        </>
      )}
      {l.amount != null && <button type="button" onClick={() => setEdit(l.id)} className="press h-9 rounded-full border-0 bg-warn/20 px-3.5 text-[0.875rem] font-semibold text-warn-ink">{L({ en: 'Change', hi: 'बदलें', hinglish: 'Badlein' })}</button>}
    </div>
  );
  const editor = (l) => edit === l.id && <LineEditor app={app} line={l} onDone={() => setEdit(null)} onRemove={() => remove(l)} />;
  const rest = bill.lines;
  return (
    <section aria-label={L({ en: 'Bill being written', hi: 'चालू बिल', hinglish: 'Chaalu bill' })} className="bill-card flex shrink-0 flex-col gap-2 p-2 text-ink">
      {/* while a line is open, room below so even the last row can rise to the top */}
      <ul className={cx('m-0 flex list-none flex-col', edit ? 'pb-36' : '')}>
        {/* one row per place on the bill: a line heard while speaking firms up in the same row */}
        {[...rest.map((l) => ({ l, heard: false })), ...hearing.map((l) => ({ l, heard: true }))].map(({ l, heard }, i) => (
          <li key={heard ? `h${i}` : l.id} className="bill-row" aria-live={heard ? 'polite' : undefined}>
            {/* a line missing its price is highlighted across the bill like a marked line on a
                receipt: full width, square, and a white rule keeps two such lines apart */}
            <div className={cx('transition-colors', asking(l, heard) ? '-mx-2 border-t-2 border-white bg-warn-tint px-2' : 'rounded-[18px]', !heard && l.fixed && 'fixed-in')} key={l.fixed || 0}>
              {row(l, heard, false, i + 1)}
              {asking(l, heard) && hint(l) && ask(l)}
              {!heard && editor(l)}
            </div>
          </li>
        ))}
        {reviewing && <li>
          <button type="button" onClick={addLine} className="press flex w-full items-center gap-2.5 rounded-[18px] border-0 bg-transparent py-3 pl-2.5 text-left text-[1rem] font-semibold text-forest hover:bg-paper/70">
            <span aria-hidden="true" className="grid w-5 shrink-0 place-items-end text-[1rem]"><Plus weight="bold" /></span>
            {L({ en: 'Add an item', hi: 'सामान जोड़ें', hinglish: 'Samaan jodein' })}
          </button>
        </li>}
      </ul>
      {/* review: how they paid and the one save, in the same card, always in reach */}
      {reviewing && !edit && <BillFoot app={app} bill={bill} />}
    </section>
  );
}

/**
 * The foot of the bill in review: how it was paid, then save. Pinned to the bottom of the card,
 * so it stays in reach however long the bill. The mic beside save adds what was forgotten.
 */
function BillFoot({ app, bill }) {
  const { L, t } = app;
  const ready = app.billReady(bill);
  const total = app.billTotal(bill);
  return (
    <footer className="foot-in sticky bottom-0 z-10 -mx-2 -mb-2 flex flex-col gap-2.5 rounded-b-[28px] border-t border-line bg-white px-3 pt-3 pb-3">
      <div className="grid grid-cols-3 gap-1 rounded-full bg-paper p-1" role="group" aria-label={L({ en: 'Paid by', hi: 'भुगतान', hinglish: 'Payment' })}>
        {['cash', 'upi', 'udhaar'].map((k) => {
          const pm = PM[k]; const on = bill.mode === k;
          return (
            <button key={k} type="button" aria-pressed={on} onClick={() => app.editBill((b) => { b.mode = k; b.modeSaid = true; })}
              className={cx('flex h-11 items-center justify-center gap-1.5 rounded-full border-0 text-[0.9375rem] font-bold transition-colors duration-200', !on && 'bg-transparent text-sub')}
              style={on ? { background: '#fff', color: pm.fg, boxShadow: `0 1px 3px rgba(15,31,23,.12), inset 0 0 0 1.5px ${pm.bg}` } : undefined}>
              <pm.Icon weight={on ? 'fill' : 'duotone'} />{L(pm.l)}
            </button>
          );
        })}
      </div>
      {bill.mode === 'udhaar' && (bill.customer && ['matched', 'new'].includes(bill.customer.status)
        ? <span className="px-1 text-[0.875rem] font-semibold text-udh-ink">{L({ en: `On ${bill.customer.name}'s khata`, hi: `${bill.customer.name} के खाते में`, hinglish: `${bill.customer.name} ke khate mein` })}</span>
        : <CustomerPick app={app} p={{ customer: bill.customer || { status: 'missing' } }} onPick={(x) => app.editBill((b) => { b.customer = x.id ? { status: 'matched', id: x.id, name: x.name } : { status: 'new', name: x.name }; })} />)}
      <div className="flex items-center gap-2.5">
        <PrimaryButton onClick={app.lodgeBill} disabled={!ready} className="min-w-0 flex-1">
          <Check weight="bold" className="shrink-0" /><span className="whitespace-nowrap">{L({ en: 'Save bill', hi: 'बिल लिखें', hinglish: 'Bill likhein' })} <span className="num">{inrR(total)}</span></span>
        </PrimaryButton>
        <button type="button" onClick={(e) => { orbFrom = e.currentTarget.getBoundingClientRect(); app.onMic(); }} aria-label={L({ en: 'Say more items', hi: 'और सामान बोलिए', hinglish: 'Aur samaan boliye' })} className="press grid size-[56px] shrink-0 place-items-center rounded-full border-0 bg-paper text-[1.375rem] text-forest"><Microphone weight="fill" /></button>
      </div>
    </footer>
  );
}

const FRACTION = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
const UNIT_L = {
  kg: { en: 'kg', hi: 'किलो', hinglish: 'kilo' }, g: { en: 'g', hi: 'ग्राम', hinglish: 'gram' },
  litre: { en: 'litre', hi: 'लीटर', hinglish: 'litre' }, ml: { en: 'ml', hi: 'ml', hinglish: 'ml' },
  packet: { en: 'packet', hi: 'पैकेट', hinglish: 'packet' }, piece: { en: 'piece', hi: 'पीस', hinglish: 'piece' }, dozen: { en: 'dozen', hi: 'दर्जन', hinglish: 'darjan' },
};

/**
 * One bill line, put right in place. It reads like a receipt row: Samaan, Kitna, Rate, and the
 * line's Kul underneath. Any two of Kitna, Rate and Kul fill the third (lineMath.js), the field
 * that was worked out is marked, and the sum is spelled out so the shopkeeper can check it.
 */
function LineEditor({ app, line, onDone, onRemove }) {
  const { L } = app;
  const short = (x) => String(x || '').split(' (')[0];
  const products = app.data.products;
  const [nm, setNm] = useState(short(line.name));
  // the stock list knows the latest price; the line may carry an older copy of the product
  const [f, setF] = useState(() => startLine(line, products.find((p) => p.id === line.product?.id) || line.product));
  const [suggest, setSuggest] = useState(false);
  const box = useRef(null);
  // keep the line being changed in view: its row at the top, the editor under it
  // (after the orb and panel have made room, so the measurement holds), just under the sticky header
  useEffect(() => {
    const t = setTimeout(() => {
      const li = box.current?.closest('li'); const card = box.current?.closest('.bill-card');
      const sc = card?.parentElement; const head = card?.querySelector('header');
      if (!li || !sc) return;
      const below = (head ? head.getBoundingClientRect().bottom : sc.getBoundingClientRect().top) + 6;
      sc.scrollBy({ top: li.getBoundingClientRect().top - below, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, 380);
    return () => clearTimeout(t);
  }, []);

  const lower = nm.trim().toLowerCase();
  const matches = lower && suggest
    ? products.filter((p) => short(p.name).toLowerCase() !== lower && [p.name, ...(p.aliases || [])].some((x) => String(x).toLowerCase().includes(lower))).slice(0, 4)
    : [];
  const pick = (p) => {
    setNm(short(p.name)); setSuggest(false);
    setF((s) => { const u = { ...s, unit: p.unit || s.unit }; return p.price && !readNum(s.rate) ? change(u, 'rate', show(p.price)) : u; });
  };

  const q = readNum(f.qty); const r = readNum(f.rate); const a = readNum(f.amount);
  const done = finish(f);
  const ok = nm.trim().length > 0 && !!done;
  const u = f.unit; const ul = u ? L(UNIT_L[u] || { en: u, hi: u, hinglish: u }) : '';
  const picks = UNITS[u]?.picks || [];

  const save = () => {
    if (!ok) return;
    const typed = nm.trim();
    const match = products.find((p) => short(p.name).toLowerCase() === typed.toLowerCase());
    app.editBill(() => {
      if (typed !== short(line.name)) { line.product = match || null; line.name = match ? match.name : typed; }
      delete line.items; // a lot priced together becomes one line once it is edited
      Object.assign(line, done);
      line.check = false; line.learned = false; line.manual = false;
    });
    onDone();
  };
  const cancel = () => { if (line.manual) onRemove(); else onDone(); };
  const keys = (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') cancel(); };

  // stacked: the label sits over its control, so every control gets the whole width
  const row = 'flex flex-col gap-1.5 py-2.5';
  const cap = 'px-0.5 text-[0.875rem] font-semibold text-sub';
  const box2 = 'flex h-12 min-w-0 items-center gap-1 rounded-[14px] bg-white px-3 focus-within:outline-3 focus-within:outline-cash';
  const input = 'num min-w-0 flex-1 border-0 bg-transparent text-[1.0625rem] font-semibold text-ink outline-none';
  const autoBox = (k) => (f.auto === k ? 'bg-cash-tint' : 'bg-white');
  const autoTag = (k) => f.auto === k && <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[0.75rem] font-bold text-cash-ink">{L({ en: 'auto', hi: 'अपने आप', hinglish: 'auto' })}</span>;
  const step = (dir) => setF((s) => stepQty(s, dir));
  const fmt = (n) => (n == null ? '' : FRACTION[n] || show(n));

  return (
    <div ref={box} className="editor-in mt-1 mb-2 flex flex-col rounded-[20px] bg-paper px-3 pt-1 pb-3 shadow-[inset_0_0_0_2px_var(--color-lime)]" role="group" aria-label={L({ en: 'Edit this line', hi: 'यह लाइन बदलें', hinglish: 'Yeh line badlein' })}>
      {/* Samaan */}
      <div className={row}>
        <label htmlFor={`ln-${line.id}`} className={cap}>{L({ en: 'Item', hi: 'सामान', hinglish: 'Samaan' })}</label>
        <span className={box2}>
          <input id={`ln-${line.id}`} autoFocus={line.manual} value={nm} onChange={(e) => { setNm(e.target.value); setSuggest(true); }} onKeyDown={keys} autoComplete="off" className={cx(input, 'font-bold')} placeholder={L({ en: 'e.g. Cheeni', hi: 'जैसे चीनी', hinglish: 'jaise Cheeni' })} />
        </span>
        {matches.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="listbox" aria-label={L({ en: 'Items in your stock', hi: 'आपके माल में', hinglish: 'Aapke maal mein' })}>
            {matches.map((p) => (
              <button key={p.id} type="button" role="option" aria-selected="false" onClick={() => pick(p)} className="press flex h-10 items-center gap-1.5 rounded-full border-0 bg-white px-3 text-[0.9375rem] font-semibold text-ink shadow-card">
                {short(p.name)}{p.price ? <span className="num font-medium text-sub">₹{show(p.price)}/{p.unit}</span> : null}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Kitna: −/+ by the unit's step, quick picks, the unit itself */}
      <div className={cx(row, 'border-t border-line-2')}>
        <label htmlFor={`lq-${line.id}`} className={cap}>{L({ en: 'Qty', hi: 'मात्रा', hinglish: 'Kitna' })}</label>
        <div className="flex min-w-0 items-center gap-1.5">
          <button type="button" onClick={() => step(-1)} aria-label={L({ en: 'Less', hi: 'कम', hinglish: 'Kam' })} className="press grid size-12 shrink-0 place-items-center rounded-[14px] border-0 bg-white text-[1.125rem] text-ink"><Minus weight="bold" /></button>
          <span className={cx(box2, 'flex-1 justify-center px-2')}>
            <input id={`lq-${line.id}`} value={f.qty} onChange={(e) => setF((s) => change(s, 'qty', e.target.value))} onKeyDown={keys} onFocus={(e) => e.target.select()} inputMode="decimal" className={cx(input, 'w-0 text-center')} placeholder="—" />
          </span>
          <button type="button" onClick={() => step(1)} aria-label={L({ en: 'More', hi: 'ज़्यादा', hinglish: 'Zyada' })} className="press grid size-12 shrink-0 place-items-center rounded-[14px] border-0 bg-white text-[1.125rem] text-ink"><Plus weight="bold" /></button>
          <select value={u} onChange={(e) => setF((s) => changeUnit(s, e.target.value))} aria-label={L({ en: 'Unit', hi: 'इकाई', hinglish: 'Unit' })}
            className="h-12 shrink-0 appearance-none rounded-[14px] border-0 bg-white px-2.5 text-center text-[0.9375rem] font-semibold text-ink outline-none focus-visible:outline-3 focus-visible:outline-cash">
            {!u && <option value="">—</option>}
            {[...new Set([u, ...UNIT_LIST].filter(Boolean))].map((k) => <option key={k} value={k}>{L(UNIT_L[k] || { en: k, hi: k, hinglish: k })}</option>)}
          </select>
        </div>
        {picks.length > 0 && (
          <div className="flex gap-1.5">
            {picks.map((n) => (
              <button key={n} type="button" aria-pressed={q === n} onClick={() => setF((s) => change(s, 'qty', show(n)))}
                className={cx('press num h-9 min-w-11 flex-1 rounded-full border-0 px-2 text-[0.9375rem] font-semibold', q === n ? 'bg-forest text-lime' : 'bg-white text-ink')}>{fmt(n)}</button>
            ))}
          </div>
        )}
      </div>

      {/* Rate: the price of one unit */}
      <div className={cx(row, 'border-t border-line-2')}>
        <label htmlFor={`lr-${line.id}`} className={cap}>{L({ en: 'Rate', hi: 'रेट', hinglish: 'Rate' })}</label>
        <span className={cx(box2, autoBox('rate'))}>
          <span className="font-bold text-sub">₹</span>
          <input id={`lr-${line.id}`} value={f.rate} onChange={(e) => setF((s) => change(s, 'rate', e.target.value))} onKeyDown={keys} onFocus={(e) => e.target.select()} inputMode="decimal" className={input} placeholder="—" />
          {autoTag('rate')}
          {u && <span className="shrink-0 text-[0.9375rem] font-medium text-sub">/ {ul}</span>}
        </span>
      </div>

      {/* Kul: the line's amount, the number that goes on the bill */}
      <div className={cx(row, 'border-t-2 border-ink/15')}>
        <label htmlFor={`la-${line.id}`} className="px-0.5 text-[0.875rem] font-bold text-ink">{L({ en: 'Amount', hi: 'कुल', hinglish: 'Kul' })}</label>
        <span className={cx(box2, autoBox('amount'))}>
          <span className="text-[1.125rem] font-bold text-sub">₹</span>
          <input id={`la-${line.id}`} autoFocus={!line.manual && !f.amount} value={f.amount} onChange={(e) => setF((s) => change(s, 'amount', e.target.value))} onKeyDown={keys} onFocus={(e) => e.target.select()} inputMode="decimal" className={cx(input, 'text-[1.375rem] font-extrabold')} placeholder="0" />
          {autoTag('amount')}
        </span>
        {/* the sum, spelled out: what a shopkeeper would say aloud to check it */}
        <p className="num m-0 px-0.5 text-[0.875rem] text-sub" aria-live="polite">
          {q > 0 && r > 0 && a > 0 ? `${show(q)} ${ul} × ₹${show(r)} = ₹${show(a)}` : a > 0 && !(q > 0) ? L({ en: 'No quantity: the amount is the price', hi: 'मात्रा नहीं: कुल ही दाम है', hinglish: 'Kitna nahi: kul hi daam hai' }) : L({ en: 'Fill any two, the third fills itself', hi: 'कोई दो भरिए, तीसरा अपने आप', hinglish: 'Koi do bhariye, teesra apne aap' })}
        </p>
      </div>

      <div className="flex items-center gap-2 pt-2">
        <button type="button" onClick={onRemove} aria-label={L({ en: 'Remove this item', hi: 'यह सामान हटाएँ', hinglish: 'Yeh samaan hatayein' })} className="press grid size-12 shrink-0 place-items-center rounded-full border-0 bg-err-tint text-[1.125rem] text-err"><Trash weight="bold" /></button>
        <span className="flex-1" />
        <button type="button" onClick={cancel} className="press h-12 rounded-full border-0 bg-white px-4 text-[0.9375rem] font-semibold whitespace-nowrap text-ink">{L({ en: 'Cancel', hi: 'रद्द', hinglish: 'Rehne do' })}</button>
        <button type="button" onClick={save} disabled={!ok} className="press flex h-12 items-center gap-1.5 rounded-full border-0 bg-forest px-5 text-[1rem] font-bold whitespace-nowrap text-lime disabled:opacity-40"><Check weight="bold" />{L({ en: 'Done', hi: 'ठीक है', hinglish: 'Theek hai' })}</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ counter
// Everything saved while the mic stayed open, newest first. Each line carries the one fix a
// guess may need: Cash <-> UPI on a sale, "Paise aaye?" on an udhaar written from a name and
// an amount, and Undo. Nothing here asks; it is all after the fact.
function CounterLog({ app, log }) {
  const { L } = app;
  const live = log.filter((c) => !c.saved?.reversed);
  const total = live.filter((c) => c.saved?.type === 'cash_sale' || c.saved?.type === 'credit_sale').reduce((a, c) => a + c.saved.amount_paise, 0);
  return (
    <div className="flex shrink-0 flex-col rounded-[28px] bg-white/[.06]">
      <div className="flex items-center justify-between px-4 pt-3 pb-1.5 text-[0.875rem] font-semibold text-white/60">
        <span>{L({ en: `${live.length} written`, hi: `${live.length} लिखीं`, hinglish: `${live.length} likhi` })}</span>
        {!app.stockMode && <span className="num text-white/80">{L({ en: 'Sales', hi: 'बिक्री', hinglish: 'Sale' })} {inr(total)}</span>}
      </div>
      <ul className="m-0 flex list-none flex-col gap-1.5 px-2 pb-2">
        {log.map((c) => <CounterLine key={c.id} c={c} app={app} />)}
      </ul>
    </div>
  );
}

function CounterLine({ c, app }) {
  const { L, t } = app;
  const x = c.saved;
  const p = c.p;
  const gone = x?.reversed;
  const stock = p.type === 'stock_set' || p.type === 'stock_add';
  const k = stock ? 'stock' : x ? kindOf(x) : 'cash';
  const meta = KIND[k];
  const name = (s) => String(s || '').split(' (')[0];
  const what = p.items?.length ? p.items.map((i) => `${i.quantity ?? ''} ${name(i.name)}`.trim()).join(', ')
    : p.product ? `${p.quantity ?? ''} ${name(p.product.name)}`.trim()
      : c.customerName || p.customer?.name || L(TYPE[p.type] || {});
  const assumed = (code) => (p.issues || []).find((i) => i.code === code);
  const typeSw = assumed('type_assumed');
  const chip = 'h-9 rounded-full border-0 px-3 text-[0.875rem] font-bold';
  // Tap the sale to fix it: each item's price, and one way of paying for the whole sale.
  const canOpen = x && !gone && !stock;
  const body = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl text-[1.0625rem]" style={{ background: meta.tint, color: meta.fg }}><meta.Icon weight="duotone" /></span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className={cx('truncate text-[0.9375rem] font-semibold', gone && 'line-through')}>{what}</span>
        <span className="text-[0.8125rem] text-sub">{stock ? `${L({ en: 'Stock now', hi: 'अब माल', hinglish: 'Ab stock' })} ${c.stockAfter ?? ''}` : L(meta.l)}</span>
      </span>
      {!stock && <span className="num shrink-0 text-[1rem] font-bold">{x ? inr(x.amount_paise) : inrR(p.amount)}</span>}
      {canOpen && <CaretRight weight="bold" className="shrink-0 text-[0.875rem] text-sub" aria-hidden="true" />}
    </>
  );
  return (
    <li className={cx('flex items-center gap-2.5 rounded-[20px] bg-white px-3 py-2 text-ink', gone && 'opacity-50')}>
      {canOpen ? (
        <button type="button" onClick={() => app.openSheet('txn', { ...x, onChanged: (tx) => app.replaceSaved(c, tx) })}
          aria-label={`${what} · ${inr(x.amount_paise)} · ${L(meta.l)} · ${L({ en: 'change', hi: 'बदलें', hinglish: 'badlein' })}`}
          className="flex min-w-0 flex-1 items-center gap-2.5 border-0 bg-transparent p-0 text-left text-ink">{body}</button>
      ) : <span className="flex min-w-0 flex-1 items-center gap-2.5">{body}</span>}
      {!gone && x?.type === 'credit_sale' && typeSw && (
        <button type="button" className={cx(chip, 'shrink-0 bg-cash-tint text-cash-ink')}
          onClick={() => app.switchSaved(c, typeSw.options?.includes('collection') ? { type: 'collection', payment_mode: 'cash' } : { type: 'cash_sale', payment_mode: 'cash' })}>
          {typeSw.options?.includes('collection') ? L({ en: 'Got paid?', hi: 'पैसे आए?', hinglish: 'Paise aaye?' }) : L({ en: 'Paid cash?', hi: 'नकद दिए?', hinglish: 'Cash diye?' })}
        </button>
      )}
      {x && !gone && (
        <button type="button" onClick={() => app.undoSave(c)} aria-label={t('undo')} className="grid size-9 shrink-0 place-items-center rounded-full border-0 bg-paper text-[1rem] text-sub"><ArrowCounterClockwise weight="bold" /></button>
      )}
    </li>
  );
}

// ------------------------------------------------------------------ review
function Review({ app, onClose }) {
  const { t, L, talk } = app;
  const ask = talk.feed.find((f) => f.kind === 'card' && f.state === 'pending' && blockers(f.p).includes('mode'));
  return (
    <div role="dialog" aria-modal="true" aria-label="Munshi" className="fixed inset-0 z-40 mx-auto flex max-w-[480px] animate-fade flex-col bg-paper">
      <div className="flex items-center justify-between gap-2 px-5 pt-[max(16px,env(safe-area-inset-top))]">
        <button type="button" onClick={app.onMic} className="flex h-11 items-center gap-1.5 rounded-full border-0 bg-white pr-4 pl-3 text-[0.9375rem] font-semibold shadow-card"><Microphone weight="fill" className="text-[1.0625rem]" />{L({ en: 'Say again', hi: 'फिर बोलें', hinglish: 'Phir bolein' })}</button>
        <h1 className="m-0 text-[1.0625rem] font-bold">Munshi</h1>
        <CircleButton label={t('close')} onClick={onClose}><X weight="bold" /></CircleButton>
      </div>
      <div className={cx('flex-1 overflow-y-auto pt-[18px]', ask ? 'pb-[260px]' : 'pb-28')}>
        {app.talk.line && !ask && <p className="m-0 px-6 pb-3 text-[1.375rem] leading-tight font-bold tracking-[-.02em] text-pretty" aria-live="polite">{tr(app.talk.line, app.lang)}</p>}
        <div className="flex flex-col gap-3">
          {talk.feed.map((f) => {
            if (f.kind === 'user') return <Said key={f.id} f={f} app={app} />;
            if (f.kind === 'card') return <Slip key={f.id} c={f} app={app} />;
            if (f.kind === 'answer') return <Answer key={f.id} item={f} app={app} />;
            if (f.text === talk.line && !f.retry) return null;
            return (
              <div key={f.id} className={cx('mx-4 flex items-center gap-2.5 rounded-[22px] px-4 py-3 text-[0.9375rem] font-semibold', f.error ? 'bg-err-tint text-err' : 'bg-white')}>
                {f.error ? <Warning weight="duotone" className="shrink-0 text-[1.125rem]" /> : <Info weight="duotone" className="shrink-0 text-[1.125rem]" />}
                <span className="flex-1">{L(f.text)}</span>
                {f.retry && <button type="button" onClick={() => app.handleUtterance(f.retry.text, f.retry.source)} className="flex h-10 items-center gap-1 rounded-full border-0 bg-white px-3 text-[0.875rem] font-bold"><ArrowsClockwise weight="bold" />{t('retry')}</button>}
              </div>
            );
          })}
        </div>
      </div>
      {ask ? <PayPanel c={ask} app={app} /> : (
        <div className="absolute inset-x-0 bottom-0 grid grid-cols-[1fr_1.4fr] gap-2.5 bg-[linear-gradient(180deg,rgba(243,244,240,0),#F3F4F0_35%)] px-4 pt-8 pb-[max(20px,env(safe-area-inset-bottom))]">
          <PrimaryButton tone="white" onClick={onClose}>{t('done')}</PrimaryButton>
          <PrimaryButton onClick={app.onMic}><Microphone weight="fill" />{L({ en: 'Next sale', hi: 'अगली बिक्री', hinglish: 'Agli sale' })}</PrimaryButton>
        </div>
      )}
    </div>
  );
}

function Said({ f, app }) {
  const { t, L } = app;
  const src = f.source === 'demo' ? t('demoLabel') : f.source === 'typed' ? t('typedLabel') : L({ en: 'Voice', hi: 'आवाज़', hinglish: 'Awaaz', ta: 'குரல்' });
  return (
    <div className="mx-4 flex flex-col gap-0.5 rounded-[22px] bg-well/70 px-4 py-3">
      <span className="text-[0.875rem] font-semibold text-sub">{t('heard')} · {src}</span>
      <span className="text-[1.0625rem] font-semibold">“{f.text}”</span>
    </div>
  );
}

/** "How did they pay?" — the three big buttons from the design, when the mode was not said. */
function PayPanel({ c, app }) {
  const { L } = app;
  const p = c.p;
  const set = (fn) => { fn(); app.bump(); app.resolved(c); };
  const pick = (k) => set(() => {
    dropIssues(p, 'mode');
    if (k === 'udhaar') { p.type = 'credit_sale'; p.payment_mode = 'credit'; if (!p.customer || p.customer.status === 'none') p.customer = { status: 'missing' }; } else { p.type = 'cash_sale'; p.payment_mode = k; }
  });
  return (
    <div className="absolute inset-x-0 bottom-0 flex animate-sheet flex-col gap-3.5 rounded-t-[34px] bg-white px-[18px] pt-3.5 pb-[max(24px,env(safe-area-inset-bottom))] shadow-sheet">
      <span className="h-1 w-[38px] self-center rounded-sm bg-line-2" aria-hidden="true" />
      <div className="flex items-end justify-between">
        <span className="text-[0.875rem] font-semibold text-sub">{L({ en: 'Total', hi: 'कुल', hinglish: 'Total' })}</span>
        <span className="num text-[2.5rem] leading-none font-extrabold tracking-[-.04em]">{p.amount > 0 ? inrR(p.amount) : '—'}</span>
      </div>
      <span className="text-[0.875rem] font-semibold">{L({ en: 'How did they pay?', hi: 'पैसे कैसे दिए?', hinglish: 'Paise kaise diye?' })}</span>
      <div className="grid grid-cols-3 gap-2">
        {['cash', 'upi', 'udhaar'].map((k) => <PayButton key={k} k={k} app={app} onClick={() => pick(k)} />)}
      </div>
    </div>
  );
}
export function PayButton({ k, app, onClick, on }) {
  const m = PM[k]; const I = m.Icon;
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className="press press-lg flex h-[92px] flex-col items-center justify-center gap-1.5 rounded-[24px] border-0"
      style={{ background: m.tint, color: m.fg, boxShadow: on ? `inset 0 0 0 2px ${m.bg}` : 'none' }}>
      <span className="grid size-10 place-items-center rounded-full text-[1.25rem] text-white" style={{ background: m.bg, boxShadow: `0 6px 14px -6px ${m.bg}` }}><I weight="duotone" /></span>
      <span className="text-[1rem] font-bold">{app.L(m.l)}</span>
    </button>
  );
}

// ------------------------------------------------------------------ the slip
/** What will be (or was) written. Asks right on the slip, and saves itself once nothing is missing. */
function Slip({ c, app }) {
  const { t, L, data, save, bump } = app;
  const [pricing, setPricing] = useState(null); // the bill line being priced by a tap
  const p = c.p;
  const blk = blockers(p);
  const open = c.state === 'pending' || c.state === 'failed';
  const isStock = p.type === 'stock_set' || p.type === 'stock_add';
  const a = p.amount > 0 ? Math.round(p.amount * 100) : null;
  const set = (fn) => { fn(); bump(); app.resolved(c); };
  const k = p.type === 'reverse' ? 'rev' : p.type === 'cash_sale' ? (p.payment_mode === 'upi' ? 'upi' : 'cash') : kindOf({ type: p.type || 'reversal' });
  // A sale whose payment is not known yet is neither Cash nor UPI: show it neutral until picked
  const modeOpen = p.type === 'cash_sale' && !p.payment_mode;
  const meta = modeOpen ? { ...KIND.exp, Icon: KIND.cash.Icon, amt: 'var(--color-ink)', l: { en: 'Sale', hi: 'बिक्री', hinglish: 'Sale', ta: 'விற்பனை' } }
    : p.type || p.type === 'reverse' ? KIND[k] : { ...KIND.rev, Icon: Question, tint: 'var(--color-udh-tint)', fg: 'var(--color-udh-ink)' };

  const issues = open ? (p.issues || []) : [];
  const missing = open ? blk.filter((f) => !(p.issues || []).some((i) => i.field === f && i.blocking)) : [];
  const asks = [...issues.filter((i) => i.blocking && i.field !== 'mode'), ...missing.filter((f) => f === 'amount' || f === 'customer').map((f) => ({ field: f, blocking: true, message: f === 'amount' ? { hi: 'कितने रुपये?', hinglish: 'Kitne rupaye?', en: 'How much?' } : { hi: 'किसके खाते में?', hinglish: 'Kiske khate mein?', en: 'Whose khata?' } }))];
  const notes = issues.filter((i) => !i.blocking && i.code !== 'ai');
  const pickMatched = (x) => ({ status: 'matched', id: x.id, name: x.name, note: x.note, balance_paise: x.balance_paise });

  const title = p.type === 'reverse' ? L(TYPE.reverse) : isStock ? L(TYPE[p.type]) : p.type ? L(meta.l) : L(TYPE.null);
  const who = p.customer && ['matched', 'new'].includes(p.customer.status) ? p.customer.name : p.supplier || null;
  let effect = null;
  if (p.type === 'credit_sale' && a && p.customer?.status === 'matched') effect = `${L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' })} ${inr(p.customer.balance_paise ?? 0)} → ${inr(c.afterBalance ?? (p.customer.balance_paise ?? 0) + a)}`;
  else if (p.type === 'collection' && a && p.customer?.status === 'matched' && p.customer.balance_paise != null) effect = `${L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' })} ${inr(p.customer.balance_paise)} → ${inr(c.afterBalance ?? p.customer.balance_paise - a)}`;
  else if (p.type === 'expense' && a) effect = L(CATEGORY[p.category] || CATEGORY.other);
  else if (isStock && p.product) effect = `${p.product.name.split(' (')[0]}: ${p.product.quantity_now ?? '?'} → ${c.state === 'saved' ? c.stockAfter : p.type === 'stock_set' ? p.quantity : (p.product.quantity_now ?? 0) + (p.quantity ?? 0)} ${p.unit || p.product.unit}`;
  else if (p.type === 'reverse') effect = L({ en: 'The original stays in the record', hi: 'मूल एंट्री रिकॉर्ड में रहेगी', hinglish: 'Original entry record mein rahegi' });

  return (
    <div className={cx('mx-4 flex animate-in flex-col gap-3 rounded-[28px] bg-white px-4 py-3.5 shadow-card', c.state === 'cancelled' && 'opacity-50')}>
      <div className="flex items-center gap-3">
        <span className="grid size-[42px] shrink-0 place-items-center rounded-[15px] text-[1.125rem]" style={{ background: meta.tint, color: meta.fg }} aria-hidden="true"><meta.Icon weight="duotone" /></span>
        <div className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-[1.0625rem] font-bold">{!p.type && who ? who : <>{title}{who ? ` · ${who}` : ''}</>}</span>
          <span className="text-[0.875rem] text-sub">{[c.saved?.bill_no != null && billNo(c.saved.bill_no), p.business_date && p.business_date !== istToday() ? shortDate(p.business_date) : t('today'), effect].filter(Boolean).join(' · ')}</span>
        </div>
        <span className="num text-[1.25rem] font-extrabold tracking-[-.02em]" style={{ color: a || isStock ? meta.amt : 'var(--color-udh-ink)' }}>
          {isStock ? `${p.quantity ?? '?'} ${p.unit || p.product?.unit || ''}` : a ? inr(a) : p.type === 'reverse' ? inr(p.target.amount_paise) : '?'}
        </span>
      </div>

      {p.items?.length > 0 && (
        <div className="rounded-[20px] bg-chip px-3.5 py-1 [&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line-2">
          {p.items.map((i, n) => {
            const amt = i.amount_paise ?? (i.amount != null ? Math.round(i.amount * 100) : null);
            return (
              <div key={n} className="py-2.5">
              <div className="flex items-center justify-between gap-3 text-[0.9375rem]">
                <span className="font-semibold">{(i.name || i.product?.name || '').split(' (')[0]}{i.quantity != null && <span className="font-medium text-sub"> · {+Number(i.quantity).toFixed(2)} {i.unit || ''}</span>}</span>
                {/* a line without its own price is fine when the bill total was said */}
                {amt != null ? <span className="num font-bold">{inr(amt)}{i.learned && open && <span className="sr-only"> ({L({ en: 'price from earlier sales', hi: 'पिछली बिक्री का दाम', hinglish: 'pichhli sale ka daam' })})</span>}</span>
                  : !(a > 0) && (open && !asks.some((x) => x.line === n)
                    ? <button type="button" onClick={() => setPricing(pricing === n ? null : n)} aria-expanded={pricing === n} className="-my-1 h-8 rounded-full border-0 bg-white px-3 text-[0.875rem] font-semibold text-forest">{L({ en: 'Add price', hi: 'दाम डालें', hinglish: 'Daam daalein' })}</button>
                    : <span className="font-semibold text-sub">{L({ en: 'price?', hi: 'दाम?', hinglish: 'daam?' })}</span>)}
              </div>
              {pricing === n && amt == null && open && (
                <div className="pt-2"><Ask label={L({ en: `Price of ${(i.name || i.product?.name || '').split(' (')[0]}`, hi: `${(i.name || i.product?.name || '').split(' (')[0]} का दाम`, hinglish: `${(i.name || i.product?.name || '').split(' (')[0]} ka daam` })} prefix="₹" inputMode="decimal" onSubmit={(v) => { const x = Number(v); if (x > 0) { setPricing(null); set(() => priceLine(p, n, x)); } }} /></div>
              )}
              </div>
            );
          })}
        </div>
      )}

      {asks.map((i, n) => (
        <div key={n} className="flex flex-col gap-2 rounded-[18px] bg-warn-tint p-3">
          {/* the headline already asks it when this is the only question */}
          {(asks.length > 1 || !app.talk.line || tr(app.talk.line, app.lang) !== L(i.message)) && <span className="text-[0.875rem] font-semibold text-warn-ink">{L(i.message)}</span>}
          {i.field === 'customer' ? <CustomerPick app={app} p={p} onPick={(x) => set(() => { p.customer = x.id ? pickMatched(x) : { status: 'new', name: x.name }; dropIssues(p, 'customer'); })} />
            : i.field === 'amount' ? (
              <>
                {i.options?.length > 0 && <div className="flex gap-1.5">{i.options.map((v) => <Chip key={v} onClick={() => set(() => answerAmount(p, v))}>{inrR(v)}</Chip>)}</div>}
                <Ask key={`${i.code}-${i.line}`} label={i.code === 'bill_total_missing' ? L({ en: 'Bill total', hi: 'बिल का कुल', hinglish: 'Bill ka total' }) : i.line != null ? L({ en: 'Price of this item', hi: 'इस चीज़ का दाम', hinglish: 'Is cheez ka daam' }) : t('amount')} prefix="₹" inputMode="decimal" onSubmit={(v) => { const x = Number(v); if (x > 0) set(() => answerAmount(p, x)); }} />
              </>
            ) : i.field === 'type' ? (
              <div className="flex flex-wrap gap-1.5">{(i.options || ENTRY_TYPES).map((ty) => <Chip key={ty} onClick={() => set(() => { p.type = ty; dropIssues(p, 'type'); if ((ty === 'credit_sale' || ty === 'collection') && (!p.customer || p.customer.status === 'none')) p.customer = { status: 'missing' }; if (ty === 'credit_sale') p.payment_mode = 'credit'; })}>{i.options ? L(PERSON_TYPE[ty]) : L(TYPE[ty])}</Chip>)}</div>
            ) : i.field === 'quantity' ? (
              <Ask label="Quantity" inputMode="decimal" onSubmit={(v) => set(() => { p.quantity = Number(v); dropIssues(p, 'quantity'); })} />
            ) : null}
        </div>
      ))}
      {notes.map((i, n) => <p key={n} className="m-0 flex gap-1.5 text-[0.875rem] text-sub"><Info weight="duotone" className="mt-0.5 shrink-0" />{L(i.message)}</p>)}

      {c.state === 'failed' && <p role="alert" className="m-0 flex items-center gap-1.5 text-[0.875rem] font-semibold text-udh-ink"><Warning weight="bold" />{c.error || t('failed')}</p>}
      {open && (
        <div className="flex gap-2">
          {(c.state === 'failed' || !blk.length) && <PrimaryButton className="h-12 flex-1 text-[1rem]" onClick={() => save(c.id)}>{c.state === 'failed' ? <><ArrowsClockwise weight="bold" />{t('retry')}</> : <><Check weight="bold" />{t('save')}</>}</PrimaryButton>}
          {blk.length > 0 && c.state !== 'failed' && <span className="flex-1 self-center text-[0.875rem] text-sub">{blk.every((f) => f === 'mode')
            ? L({ en: 'Tap how they paid. It saves itself.', hi: 'भुगतान चुनिए, एंट्री अपने आप लिख जाएगी।', hinglish: 'Payment chuniye, entry apne aap likh jayegi.' })
            : L({ en: 'Answer above and it saves itself.', hi: 'ऊपर जवाब दीजिए, एंट्री अपने आप लिख जाएगी।', hinglish: 'Upar jawaab dijiye, entry apne aap likh jayegi.' })}</span>}
          {p.type !== 'reverse' && <SmallButton label={t('edit')} onClick={() => app.openSheet('entry', { type: p.type || 'cash_sale', amount: p.amount, mode: p.payment_mode, customerId: p.customer?.status === 'matched' ? p.customer.id : '', newName: p.customer?.status === 'new' ? p.customer.name : '', category: p.category, date: p.business_date, replaces: c })}><PencilSimple weight="bold" /></SmallButton>}
          <SmallButton label={t('cancel')} onClick={() => set(() => { c.state = 'cancelled'; })}><X weight="bold" /></SmallButton>
        </div>
      )}
      {c.state === 'saving' && <span className="text-[0.875rem] font-semibold text-sub">{t('saving')}</span>}
      {c.state === 'queued' && <span className="flex items-center gap-1.5 text-[0.875rem] font-semibold text-warn-ink"><ArrowsClockwise weight="bold" />{t('queuedNote')}</span>}
      {c.state === 'cancelled' && <span className="text-[0.875rem] text-sub">{t('cancelled')}</span>}
      {c.state === 'saved' && (
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[0.875rem] font-bold text-cash-ink"><Check weight="bold" />{t('saved')}</span>
          {c.saved && !c.saved.reversed && <button type="button" onClick={() => { c.saved.reversed = true; app.queueReverse({ ...c.saved, customer_name: c.customerName }); }} className="flex h-10 items-center gap-1 rounded-full border-0 bg-paper px-3.5 text-[0.875rem] font-bold"><ArrowCounterClockwise weight="bold" />{t('undo')}</button>}
        </div>
      )}
    </div>
  );
}

const Chip = ({ children, onClick }) => (
  <button type="button" onClick={onClick} className="press h-11 flex-1 rounded-full border-0 bg-white px-3.5 text-[1rem] font-bold whitespace-nowrap shadow-[inset_0_0_0_1.5px_var(--color-warn-line)]">{children}</button>
);
const SmallButton = ({ label, onClick, children }) => (
  <button type="button" aria-label={label} onClick={onClick} className="grid size-12 shrink-0 place-items-center rounded-full border-0 bg-paper text-[1.125rem]">{children}</button>
);

function Ask({ label, prefix, inputMode, onSubmit }) {
  const [v, setV] = useState('');
  const go = () => { if (v.trim()) onSubmit(v.trim()); };
  return (
    <div className="flex gap-2">
      <label className="flex h-12 min-w-0 flex-1 items-center gap-1 rounded-full bg-white px-4 focus-within:outline-3 focus-within:outline-cash">
        {prefix && <span className="font-bold text-sub">{prefix}</span>}
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} inputMode={inputMode} aria-label={label} placeholder={label} className="min-w-0 flex-1 border-0 bg-transparent text-[1rem] outline-none" />
      </label>
      <button type="button" onClick={go} className="h-12 rounded-full border-0 bg-forest px-5 text-[1rem] font-bold text-lime">OK</button>
    </div>
  );
}

/** "Whose khata?": the ambiguous matches first, then the regulars, or a new name. */
function CustomerPick({ app, p, onPick }) {
  const { L, data } = app;
  const [q, setQ] = useState('');
  const cands = p.customer?.status === 'ambiguous' ? p.customer.candidates.map((c) => ({ ...c, balance_paise: data.customers.find((x) => x.id === c.id)?.balance_paise ?? 0 })) : [];
  const ql = q.trim().toLowerCase();
  const list = (cands.length && !ql ? cands : data.customers.filter((c) => !ql || c.name.toLowerCase().includes(ql) || (c.aliases || []).some((a) => a.toLowerCase().includes(ql)))).slice(0, 5);
  const exact = data.customers.some((c) => c.name.toLowerCase() === ql);
  return (
    <div className="flex flex-col gap-2">
      <label className="flex h-12 items-center gap-2 rounded-full bg-white px-4 text-sub focus-within:outline-3 focus-within:outline-cash">
        <MagnifyingGlass weight="bold" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L({ en: 'Type a name', hi: 'नाम लिखें', hinglish: 'Naam likhein' })} aria-label={L({ en: 'Customer name', hi: 'ग्राहक का नाम', hinglish: 'Grahak ka naam' })} className="min-w-0 flex-1 border-0 bg-transparent text-[1rem] text-ink outline-none" />
      </label>
      <div className="rounded-[20px] bg-white px-3 [&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line">
        {list.map((c) => (
          <button key={c.id} type="button" onClick={() => onPick(c)} className="flex w-full items-center gap-3 border-0 bg-transparent py-2.5 text-left">
            <Avatar name={c.name} size={40} />
            <span className="flex min-w-0 flex-1 flex-col leading-tight"><span className="text-[1rem] font-semibold">{c.name}{c.note ? ` · ${c.note}` : ''}</span><span className="text-[0.875rem] text-sub">{L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' })} {inr(c.balance_paise)}</span></span>
            <CaretRight weight="bold" className="text-faint" />
          </button>
        ))}
        {ql.length > 1 && !exact && (
          <button type="button" onClick={() => onPick({ name: q.trim() })} className="flex w-full items-center gap-3 border-0 bg-transparent py-3 text-left text-[1rem] font-semibold">
            <span className="grid size-10 place-items-center rounded-full bg-paper text-[1.125rem]"><UserPlus weight="duotone" /></span>
            {L({ en: 'New customer', hi: 'नया ग्राहक', hinglish: 'Naya grahak' })}: {q.trim()}
          </button>
        )}
      </div>
    </div>
  );
}

function Answer({ item, app }) {
  const { t, L } = app;
  const a = item.answer;
  const debtors = (a.intent === 'debtors_list' || a.intent === 'top_debtor') ? a.data?.debtors || [] : [];
  return (
    <div className="mx-4 flex animate-in flex-col gap-3 rounded-[28px] bg-white px-4 py-4 shadow-card">
      <p className="m-0 text-[1.125rem] leading-snug font-semibold text-pretty">{L(a.text)}</p>
      {(a.needs === 'customer' || a.suggestions?.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {a.needs === 'customer' && a.data.candidates.map((c) => <button key={c.id} type="button" onClick={() => { app.closeTalk(); app.go('customer', { id: c.id }); }} className="h-10 rounded-full border-0 bg-paper px-4 text-[0.9375rem] font-semibold">{c.name}{c.note ? ` · ${c.note}` : ''}</button>)}
          {a.suggestions?.map((q) => <button key={q} type="button" onClick={() => app.handleUtterance(q, 'typed')} className="h-10 rounded-full border-0 bg-lime-soft px-4 text-[0.9375rem] font-semibold text-forest">{q}</button>)}
        </div>
      )}
      {debtors.length > 0 && (
        <div className="rounded-[20px] bg-chip px-3 [&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line-2">
          {debtors.slice(0, 5).map((c) => (
            <button key={c.id} type="button" onClick={() => { app.closeTalk(); app.go('customer', { id: c.id }); }} className="flex w-full items-center gap-3 border-0 bg-transparent py-2.5 text-left">
              <Avatar name={c.name} size={36} /><span className="flex-1 text-[0.9375rem] font-semibold">{c.name}</span><span className="num text-[0.9375rem] font-bold text-udh-ink">{inr(c.balance_paise)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[0.875rem] text-sub">{a.intent !== 'unknown_question' && a.intent !== 'not_tracked' ? `${t('fromRecords')}${item.engine?.startsWith('claude') ? ' · AI' : ''}` : ''}</span>
        <button type="button" onClick={() => app.speak(a.text, { force: true })} className="flex h-10 items-center gap-1.5 rounded-full border-0 bg-paper px-3.5 text-[0.875rem] font-bold"><SpeakerHigh weight="duotone" />{L({ en: 'Hear again', hi: 'फिर सुनाओ', hinglish: 'Phir sunao' })}</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ done
function Done({ app, saved, onClose }) {
  const { t, L } = app;
  const last = saved[saved.length - 1];
  const x = last.saved;
  const reversal = last.p.type === 'reverse';
  const k = reversal ? 'rev' : x ? kindOf(x) : last.p.type === 'credit_sale' ? 'udhaar' : last.p.payment_mode === 'upi' ? 'upi' : 'cash';
  const meta = KIND[k];
  // Queued entries count too: they are written on this phone and will be sent.
  const total = saved.reduce((s, c) => s + (c.saved?.amount_paise ?? Math.round((c.p.amount || 0) * 100)), 0);
  const name = last.customerName || last.p.customer?.name;
  const label = reversal ? L({ en: 'Entry undone', hi: 'एंट्री वापस ली', hinglish: 'Entry wapas li' }) : saved.length > 1 ? L({ en: `${saved.length} entries saved`, hi: `${saved.length} एंट्री लिखीं`, hinglish: `${saved.length} entries likhi` })
    : k === 'udhaar' ? L({ en: `Added to ${name}'s khata`, hi: `${name} के खाते में जुड़ा`, hinglish: `${name} ke khate mein juda` })
      : k === 'got' ? L({ en: `Got back from ${name}`, hi: `${name} से वापस मिला`, hinglish: `${name} se wapas mila` })
        : k === 'cash' || k === 'upi' ? L({ en: 'Sale saved', hi: 'बिक्री लिख ली', hinglish: 'Sale likh li' }) : L({ en: 'Saved', hi: 'लिख लिया', hinglish: 'Likh liya' });
  const queuedOnly = saved.every((c) => c.state === 'queued');
  const stockLeft = last.stockLeft ? `${last.stockLeft.name.split(' (')[0]}: ${+Number(last.stockLeft.quantity).toFixed(2)} ${last.stockLeft.unit} ${L({ en: 'left', hi: 'बचा', hinglish: 'bacha' })}` : null;
  const metaLine = [x?.bill_no != null && `${t('bill')} ${billNo(x.bill_no)}`, (k === 'udhaar' || k === 'got') && last.afterBalance != null ? `${L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' })} ${inr(last.afterBalance)}` : stockLeft, queuedOnly && t('queuedNote')].filter(Boolean).join(' · ');
  const glow = meta.tint || (reversal ? 'var(--color-well)' : 'var(--color-cash-tint)');
  const amount = reversal ? last.p.target?.amount_paise || 0 : saved.length > 1 ? total : x?.amount_paise ?? Math.round((last.p.amount || 0) * 100);
  const canUndo = saved.length === 1 && x && !x.reversed;
  return (
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-40 mx-auto flex max-w-[480px] animate-fade flex-col items-center"
      style={{ background: `radial-gradient(80% 50% at 50% 30%, ${glow}, rgba(243,244,240,0) 70%), var(--color-paper)` }}>
      <div className="mt-[max(120px,18dvh)]"><CheckBurst bg={meta.bg || (reversal ? 'var(--color-ink)' : 'var(--color-cash)')} /></div>
      <span className="mt-7 animate-in text-[1.0625rem] font-semibold text-sub [animation-delay:.3s]" aria-live="polite">{label}</span>
      <span className="num animate-in text-[3.75rem] leading-[1.05] font-extrabold tracking-[-.045em] [animation-delay:.38s]">{R(amount)}</span>
      {saved.length === 1 && (
        <span className="mt-2 flex h-[34px] animate-in items-center gap-1.5 rounded-full px-3.5 text-[0.9375rem] font-bold [animation-delay:.46s]" style={{ background: meta.tint, color: meta.fg }}>
          <meta.Icon weight="duotone" />{L(meta.l)}
        </span>
      )}
      {metaLine && <span className="mt-3.5 animate-in px-8 text-center text-[0.9375rem] text-sub [animation-delay:.5s]">{metaLine}</span>}
      {canUndo && (
        <div className="mt-5 flex animate-in gap-2 [animation-delay:.56s]">
          <button type="button" onClick={() => { app.undoSave(last); onClose(); }} className="flex h-11 items-center gap-1.5 rounded-full border-0 bg-white px-4 text-[0.9375rem] font-bold shadow-card"><ArrowCounterClockwise weight="bold" />{t('undo')}</button>
          <button type="button" onClick={() => { onClose(); app.openSheet(x.items?.length ? 'txn' : 'entry', x.items?.length ? x : editPayload(x)); }} className="flex h-11 items-center gap-1.5 rounded-full border-0 bg-white px-4 text-[0.9375rem] font-bold shadow-card"><PencilSimple weight="bold" />{t('edit')}</button>
        </div>
      )}
      <div className="absolute inset-x-4 bottom-[max(24px,env(safe-area-inset-bottom))] grid animate-in grid-cols-[1fr_1.4fr] gap-2.5 [animation-delay:.6s]">
        <PrimaryButton tone="white" className="h-[60px]" onClick={() => { onClose(); app.go('home'); }}>{L({ en: 'Home', hi: 'होम', hinglish: 'Home' })}</PrimaryButton>
        <PrimaryButton className="h-[60px]" onClick={() => { app.beginTurn(); app.onMic(); }}><Microphone weight="fill" />{L({ en: 'Next sale', hi: 'अगली बिक्री', hinglish: 'Agli sale' })}</PrimaryButton>
      </div>
    </div>
  );
}
