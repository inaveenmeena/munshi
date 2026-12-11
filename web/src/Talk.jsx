// The voice screen. Three moments, one overlay:
//   listening  dark green, the orb, live words           (design: LISTEN)
//   review     light, slips; Munshi asks only what is unclear (design: REVIEW + PAY, UDHAAR PICK)
//   done       the saved sale, big, with Undo and Next sale    (design: DONE)
import { useState, useEffect, useRef } from 'react';
import { X, Microphone, ArrowRight, Keyboard, PaperPlaneRight, SpeakerHigh, CaretRight, Info, ArrowsClockwise, Warning, UserPlus, MagnifyingGlass, Check, PencilSimple, ArrowCounterClockwise, Question, Trash, Plus } from '@phosphor-icons/react';
import { TYPE, CATEGORY, tr } from './i18n.js';
import { inr, inrR, istToday, shortDate, billNo, editPayload } from './lib.js';
import { blockers, dropIssues, answerAmount, priceLine } from './App.jsx';
import { PM, KIND, kindOf, R, cx, Logo, Bars, Orb, CheckBurst, Avatar, PrimaryButton, CircleButton } from './ui.jsx';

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
  // Counter mode keeps the listening screen, with everything saved so far listed under it.
  // a notice (mic blocked, nothing heard) does not take the open bill off the screen; it shows above the panel
  const billOpen = app.bill?.lines.length > 0 || app.hearing.length > 0;
  const notices = talkItems.filter((f) => f.kind === 'bot' && f.error && !f.retry);
  const counting = app.counterOn && (app.counterLog.length > 0 || billOpen) && !unresolved && (billOpen ? talkItems.length === notices.length : !talkItems.length);
  if (counting) return <Listening app={app} typing={typing || (billOpen && notices.length > 0)} setTyping={setTyping} onClose={close} busy={busy} note={billOpen && notices.length ? L(notices[notices.length - 1].text) : null} />;
  if (!listening && !busy && !unresolved && saved.length && !talkItems.length) return <Done app={app} saved={saved} onClose={close} />;
  // Mic blocked or no speech engine: stay on the listening screen, open for typing, with the reason.
  const onlyErrors = feed.length > 0 && feed.every((f) => f.kind === 'bot' && f.error && !f.retry);
  // Dark listening screen while hearing / thinking, and before anything was said.
  if (listening || busy || onlyErrors || !feed.some((f) => f.kind !== 'user')) return <Listening app={app} typing={typing || onlyErrors} setTyping={setTyping} onClose={close} busy={busy} note={onlyErrors ? L(feed[feed.length - 1].text) : null} />;
  return <Review app={app} onClose={close} />;
}

// ------------------------------------------------------------------ listening
function Listening({ app, typing, setTyping, onClose, busy, note }) {
  const { t, L } = app;
  const [text, setText] = useState('');
  const listening = app.mic === 'listening';
  const last = [...app.talk.feed].reverse().find((f) => f.kind === 'user');
  // in counter mode the last sentence is already a line in the list below
  // the bill shows while it is being spoken, before the first line is written
  const bill = app.counterOn ? (app.bill || (app.hearing.length ? { lines: [], mode: 'cash', modeSaid: false } : null)) : null;
  const words = listening ? app.live : app.counterOn && (app.counterLog.length || bill) ? '' : last?.text || '';
  const log = app.counterOn ? app.counterLog : [];
  const ready = app.billReady(bill);
  // typing or a notice takes room from the bill, so the orb steps back while they are open
  const tight = !!bill && !listening && (typing || !!note);
  const label = listening ? (app.tapStop ? L({ en: 'Listening · tap when done', hi: 'सुन रहा हूँ · बोलकर दबाइए', hinglish: 'Sun raha hoon · bolkar dabaiye', ta: 'கேட்கிறேன் · முடிந்ததும் தட்டுங்கள்' }) : t('listening').replace('…', '')) : busy ? t('writing')
    : bill ? L({ en: 'Say the next item, or lodge the bill', hi: 'अगला सामान बोलिए, या बिल लिखिए', hinglish: 'Agla samaan boliye, ya bill likhiye' })
    : log.length ? L({ en: 'Paused · tap to go on', hi: 'रुका है · दबाकर आगे बोलिए', hinglish: 'Ruka hai · dabakar aage boliye' })
      : L({ en: 'Tap the mic and say the sale', hi: 'माइक दबाइए और बिक्री बोलिए', hinglish: 'Mic dabaiye aur sale boliye' });
  const send = () => { if (text.trim()) { app.handleUtterance(text.trim(), 'typed'); setText(''); setTyping(false); } };
  return (
    <div role="dialog" aria-modal="true" aria-label="Munshi" className="night fixed inset-0 z-40 mx-auto flex max-w-[480px] animate-fade flex-col">
      <div className="flex items-center justify-between px-5 pt-[max(16px,env(safe-area-inset-top))]">
        <CircleButton dark label={t('close')} onClick={onClose}><X weight="bold" /></CircleButton>
        <Logo white className="h-5 animate-in" />
        <span className="w-11" />
      </div>
      <div className={cx('flex flex-col items-center gap-3 transition-[padding] duration-500', bill ? 'pt-2' : 'pt-[22px]')}>
        <button type="button" onClick={app.counterOn ? app.pauseCounter : app.onMic} aria-label={listening ? t('stop') : t('tapToSpeak')} className="rounded-full border-0 bg-transparent p-0">
          <Orb on={listening || busy} size={bill ? (tight ? 88 : 136) : 200}><Bars live={listening} color="var(--color-lime)" /></Orb>
        </button>
        <span className="flex items-center gap-1.5 text-[0.9375rem] font-semibold tracking-[.02em] text-lime" aria-live="polite">
          {(listening || busy) && <span className="size-1.5 rounded-full bg-lime" style={{ animation: 'm-blink 1.2s infinite' }} />}{label}
        </span>
      </div>
      {/* with a bill open, the words show only while they are being heard; the bill is the record */}
      {/* with a bill open this line keeps its height, so the bill never jumps between sentences */}
      <p className={cx('m-0 px-7 text-center font-semibold tracking-[-.01em] text-pretty', bill ? (tight ? 'hidden' : 'line-clamp-2 h-[64px] pt-3 text-[1.125rem] leading-[1.4]') : cx('pt-4 text-[1.5rem] leading-[1.35]', log.length ? 'min-h-[64px]' : 'min-h-[100px]'))} aria-live="polite">
        {words ? `“${words}”` : log.length || bill ? null : <span className="text-white/45">{L({ en: '“2 kilo cheeni, 1 Maggi, 110 rupaye, UPI”', hi: '“2 किलो चीनी, 1 मैगी, 110 रुपये, UPI”', hinglish: '“2 kilo cheeni, 1 Maggi, 110 rupaye, UPI”' })}</span>}
        {listening && <span className={cx('ml-1 inline-block w-0.5 bg-lime', bill ? 'h-[20px] align-[-3px]' : 'h-[26px] align-[-4px]')} style={{ animation: 'm-blink 1s infinite' }} />}
      </p>
      {(bill || log.length > 0) && (
        // the bill scrolls on its own between the orb and the panel, however long it gets
        <div className={cx('mx-3 mb-3 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain rounded-[28px] [scrollbar-width:none]', bill && 'mt-3')}>
          {bill && <BillDraft app={app} bill={bill} />}
          {log.length > 0 && <CounterLog app={app} log={log} />}
        </div>
      )}
      <div className="mx-3 mt-auto mb-[max(12px,env(safe-area-inset-bottom))] flex shrink-0 flex-col gap-2.5 rounded-[36px] bg-white px-[18px] pt-4 pb-4 text-ink shadow-[0_-10px_40px_rgba(0,0,0,.25)]">
        {note && <p role="alert" className="m-0 flex items-start gap-2 rounded-[18px] bg-err-tint px-3.5 py-2.5 text-[0.875rem] font-semibold text-err"><Warning weight="duotone" className="mt-0.5 shrink-0" />{note}</p>}
        {typing ? (
          <div className="flex items-center gap-2">
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder={t('typeInstead')} aria-label={t('typeInstead')} enterKeyHint="send"
              className="h-[52px] min-w-0 flex-1 rounded-full border-0 bg-paper px-[18px] text-[1rem] outline-none focus-visible:outline-3 focus-visible:outline-cash" />
            <button type="button" onClick={send} aria-label={t('send')} className="grid size-[52px] shrink-0 place-items-center rounded-full border-0 bg-forest text-[1.25rem] text-lime"><PaperPlaneRight weight="fill" /></button>
          </div>
        ) : bill && !listening ? <PayPicker app={app} bill={bill} onType={() => setTyping(true)} /> : (
          <div className="flex items-center justify-between px-0.5 pt-1">
            <span className="text-[0.875rem] font-semibold text-sub">{app.stockMode ? L({ en: 'Say the item and how many', hi: 'सामान और गिनती बोलिए', hinglish: 'Samaan aur ginti boliye' }) : L({ en: 'Say items, amounts and how they paid', hi: 'सामान, रकम और भुगतान बोलिए', hinglish: 'Samaan, amount aur payment boliye' })}</span>
            <button type="button" onClick={() => { if (listening) app.onMic(); setTyping(true); }} className="flex h-11 items-center gap-1.5 rounded-full border-0 bg-paper px-3.5 text-[0.875rem] font-semibold"><Keyboard weight="duotone" />{L({ en: 'Type', hi: 'लिखें', hinglish: 'Likhein' })}</button>
          </div>
        )}
        {bill && !listening ? (
          <div className="grid grid-cols-[auto_1fr] gap-2.5">
            <button type="button" onClick={app.onMic} disabled={busy} aria-label={t('tapToSpeak')} className="grid size-[60px] place-items-center rounded-full border-0 bg-paper text-[1.375rem] text-forest"><Microphone weight="fill" /></button>
            <PrimaryButton onClick={app.lodgeBill} disabled={busy || !ready} className="w-full">
              <Check weight="bold" className="shrink-0 max-[379px]:hidden" /><span className="whitespace-nowrap">{L({ en: 'Lodge bill', hi: 'बिल लिखें', hinglish: 'Bill likhein' })} <span className="num">{inrR(app.billTotal(bill))}</span></span>
              {/* the way of paying is said on the button itself, so nobody lodges without seeing it */}
              <span className="shrink-0 rounded-full px-2 py-0.5 text-[0.875rem]" style={{ background: PM[bill.mode]?.tint, color: PM[bill.mode]?.fg }}>{L(PM[bill.mode]?.l || {})}</span>
            </PrimaryButton>
          </div>
        ) : (
        <PrimaryButton onClick={app.onMic} disabled={busy} className="w-full">
          {listening ? <>{bill ? L({ en: 'Add to bill', hi: 'बिल में जोड़ें', hinglish: 'Bill mein jodein' }) : log.length ? L({ en: 'Save this now', hi: 'अभी लिखो', hinglish: 'Abhi likho' }) : L({ en: "I'm done", hi: 'हो गया', hinglish: 'Ho gaya' })}<ArrowRight weight="bold" /></> : <><Microphone weight="fill" />{t('tapToSpeak')}</>}
        </PrimaryButton>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the open bill
/** A number that rolls to its new value (the bill total as lines land); instant with reduced motion. */
function useRolling(target, ms = 420) {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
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

/**
 * The bill being spoken: each sentence adds its items here. A price is fixed with a tap, one
 * way of paying covers the whole bill, and "Lodge bill" (below) writes it as one sale.
 */
function BillDraft({ app, bill }) {
  const { L } = app;
  const [edit, setEdit] = useState(null);
  const open = (l) => setEdit(edit === l.id ? null : l.id);
  // a line typed in by hand: opens straight into its editor
  const addLine = () => {
    const l = { id: `m${Date.now()}`, name: '', product: null, quantity: 1, unit: null, amount: null, manual: true };
    app.editBill((b) => { b.lines.push(l); }, true);
    setEdit(l.id);
  };
  const name = (s) => String(s || '').split(' (')[0];
  const hearing = app.hearing || [];
  const rows = [...bill.lines.map((l) => ({ l, heard: false })), ...hearing.map((l) => ({ l, heard: true }))];
  const total = useRolling(app.billTotal(bill) + app.billTotal({ lines: hearing }));
  return (
    <section aria-label={L({ en: 'Bill being written', hi: 'चालू बिल', hinglish: 'Chaalu bill' })} className="flex shrink-0 animate-in flex-col gap-3 rounded-[28px] bg-white px-4 py-3.5 text-ink shadow-card">
      <div className="flex items-end justify-between gap-3">
        <span className="flex flex-col leading-tight">
          <span className="text-[1.0625rem] font-bold">{L({ en: 'Bill', hi: 'बिल', hinglish: 'Bill' })}</span>
          <span className="text-[0.875rem] text-sub">{hearing.length ? L({ en: 'Writing as you speak…', hi: 'बोलते-बोलते लिख रहा हूँ…', hinglish: 'Bolte-bolte likh raha hoon…' }) : L({ en: `${bill.lines.length} ${bill.lines.length === 1 ? 'item' : 'items'} · tap a price to change it`, hi: `${bill.lines.length} चीज़ें · दाम बदलने के लिए दबाइए`, hinglish: `${bill.lines.length} cheezein · daam badalne ke liye dabaiye` })}</span>
        </span>
        <span className="num text-[1.75rem] leading-none font-extrabold tracking-[-.03em] tabular-nums" aria-live="off">{inrR(total)}</span>
      </div>
      <ul className="m-0 flex list-none flex-col rounded-[20px] bg-chip px-3.5 py-1 [&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line-2">
        {/* one row per place on the bill: a line heard while speaking firms up in the same row */}
        {rows.map(({ l, heard }, i) => (
          <li key={i} className="bill-row" aria-live={heard ? 'polite' : undefined}>
            <div className="py-1">
              {heard ? (
                <div className="flex min-h-11 items-center justify-between gap-3 text-[0.9375rem] text-ink/50 transition-colors duration-300">
                  <span className="min-w-0 font-semibold">{name(l.name)}{l.quantity != null && <span className="font-medium"> · {+Number(l.quantity).toFixed(2)} {l.unit || ''}</span>}</span>
                  <span className="num flex shrink-0 items-center gap-1.5 font-bold">{l.amount != null ? inrR(l.amount) : <span className="size-1.5 rounded-full bg-cash" style={{ animation: 'm-blink 1.2s infinite' }} aria-label={L({ en: 'listening', hi: 'सुन रहा हूँ', hinglish: 'sun raha hoon' })} />}</span>
                </div>
              ) : (
                <button type="button" onClick={() => open(l)} aria-expanded={edit === l.id}
                  aria-label={`${name(l.name)}${l.amount != null ? ` · ${inrR(l.amount)}` : ''} · ${L({ en: 'change price', hi: 'दाम बदलें', hinglish: 'daam badlein' })}`}
                  className="flex min-h-11 w-full items-center justify-between gap-3 border-0 bg-transparent px-0 text-left text-[0.9375rem] text-ink transition-colors duration-300">
                  <span className="min-w-0 font-semibold">{name(l.name)}{l.quantity != null && <span className="font-medium text-sub"> · {+Number(l.quantity).toFixed(2)} {l.unit || ''}</span>}</span>
                  {l.amount != null ? (
                    <span className={cx('num flex shrink-0 items-center gap-1.5 font-bold', l.check && 'text-udh-ink')}>
                      {l.check && <Warning weight="duotone" aria-label={L({ en: 'check this price', hi: 'दाम देख लें', hinglish: 'daam dekh lein' })} />}
                      <span key={`${l.id}-${l.amount}`} className="bill-ink">{inrR(l.amount)}</span><PencilSimple weight="bold" className="text-[0.875rem] text-sub" />
                    </span>
                  ) : <span className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[0.875rem] font-semibold text-forest">{L({ en: 'Add price', hi: 'दाम डालें', hinglish: 'Daam daalein' })}</span>}
                </button>
              )}
              {!heard && edit === l.id && <LineEditor app={app} line={l} onDone={() => setEdit(null)} />}
            </div>
          </li>
        ))}
      </ul>
      <button type="button" onClick={addLine} className="-mt-1 flex h-11 items-center justify-center gap-1.5 rounded-full border-0 bg-transparent text-[0.9375rem] font-semibold text-forest">
        <Plus weight="bold" />{L({ en: 'Add an item', hi: 'सामान जोड़ें', hinglish: 'Samaan jodein' })}
      </button>
    </section>
  );
}

/**
 * How the whole bill was paid. It sits in the fixed panel right above "Bill likhein", so it is
 * always in view when the bill is written, however long the bill or small the phone.
 */
function PayPicker({ app, bill, onType }) {
  const { L } = app;
  return (
      <div className="flex flex-col gap-2">
        <span className="flex min-h-11 items-center justify-between gap-2">
        <span className="text-[0.9375rem] font-semibold">{L({ en: 'Paid by', hi: 'भुगतान', hinglish: 'Payment' })}{!bill.modeSaid && <span className="font-medium text-sub"> · {L({ en: 'not said, usual mode', hi: 'नहीं बोला, सामान्य', hinglish: 'nahi bola, usual' })}</span>}</span>
        <button type="button" onClick={onType} className="flex h-11 shrink-0 items-center gap-1.5 rounded-full border-0 bg-paper px-3.5 text-[0.875rem] font-semibold"><Keyboard weight="duotone" />{L({ en: 'Type', hi: 'लिखें', hinglish: 'Likhein' })}</button>
        </span>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label={L({ en: 'Paid by', hi: 'भुगतान', hinglish: 'Payment' })}>
          {['cash', 'upi', 'udhaar'].map((k) => {
            const pm = PM[k]; const on = bill.mode === k;
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => app.editBill((b) => { b.mode = k; b.modeSaid = true; })}
                className="flex h-[52px] items-center justify-center gap-1.5 rounded-full border-0 text-[1rem] font-bold" style={{ background: pm.tint, color: pm.fg, boxShadow: on ? `inset 0 0 0 2px ${pm.bg}` : 'none' }}>
                <pm.Icon weight="duotone" />{L(pm.l)}
              </button>
            );
          })}
        </div>
        {bill.mode === 'udhaar' && (bill.customer && ['matched', 'new'].includes(bill.customer.status)
          ? <span className="text-[0.875rem] text-sub">{L({ en: `On ${bill.customer.name}'s khata`, hi: `${bill.customer.name} के खाते में`, hinglish: `${bill.customer.name} ke khate mein` })}</span>
          : <CustomerPick app={app} p={{ customer: bill.customer || { status: 'missing' } }} onPick={(x) => app.editBill((b) => { b.customer = x.id ? { status: 'matched', id: x.id, name: x.name } : { status: 'new', name: x.name }; })} />)}
      </div>
  );
}

/**
 * Everything on one bill line can be put right: what it is, how much, and the price. A new
 * quantity carries the old per-unit price along unless the price was changed too.
 */
function LineEditor({ app, line, onDone }) {
  const { L } = app;
  const short = (s) => String(s || '').split(' (')[0];
  const [nm, setNm] = useState(short(line.name));
  const [qty, setQty] = useState(line.quantity != null ? String(+Number(line.quantity).toFixed(3)) : '');
  const [price, setPrice] = useState(line.amount != null ? String(line.amount) : '');
  const [priceTouched, setPriceTouched] = useState(false);
  const box = useRef(null);
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, []);
  const unitPrice = line.amount != null && line.quantity ? line.amount / line.quantity : null;
  const onQty = (v) => {
    setQty(v);
    const q = Number(v);
    if (!priceTouched && unitPrice != null && q > 0) setPrice(String(Math.round(unitPrice * q * 100) / 100));
  };
  const ok = nm.trim().length > 0 && Number(price) > 0 && (qty === '' || Number(qty) > 0);
  const save = () => {
    if (!ok) return;
    const typed = nm.trim();
    const match = app.data.products.find((p) => short(p.name).toLowerCase() === typed.toLowerCase());
    app.editBill(() => {
      if (typed !== short(line.name)) { line.product = match || null; line.name = match ? match.name : typed; line.unit = match?.unit || line.unit; }
      delete line.items; // a lot priced together becomes one line once it is edited
      line.quantity = qty === '' ? null : Number(qty);
      line.amount = Number(price);
      line.check = false; line.learned = false; line.manual = false;
    });
    onDone();
  };
  const drop = () => { app.editBill((b) => { b.lines = b.lines.filter((x) => x !== line); }); onDone(); };
  const cancel = () => { if (line.manual) drop(); else onDone(); };
  const field = 'flex h-12 min-w-0 items-center gap-1 rounded-[14px] bg-white px-3.5 focus-within:outline-3 focus-within:outline-cash';
  const input = 'min-w-0 flex-1 border-0 bg-transparent text-[1rem] text-ink outline-none';
  const cap = 'px-1 text-[0.8125rem] font-semibold text-sub';
  const keys = (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') cancel(); };
  return (
    <div ref={box} className="flex flex-col gap-2 pt-1 pb-3" role="group" aria-label={L({ en: 'Edit this line', hi: 'यह लाइन बदलें', hinglish: 'Yeh line badlein' })}>
      <label className="flex flex-col gap-1">
        <span className={cap}>{L({ en: 'Item', hi: 'सामान', hinglish: 'Samaan' })}</span>
        <span className={field}><input autoFocus={line.manual} aria-label={L({ en: 'Item', hi: 'सामान', hinglish: 'Samaan' })} value={nm} onChange={(e) => setNm(e.target.value)} onKeyDown={keys} autoComplete="off" list="bill-products" className={input} /></span>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className={cap}>{L({ en: 'Quantity', hi: 'मात्रा', hinglish: 'Kitna' })}</span>
          <span className={field}><input aria-label={L({ en: 'Quantity', hi: 'मात्रा', hinglish: 'Kitna' })} value={qty} onChange={(e) => onQty(e.target.value)} onKeyDown={keys} onFocus={(e) => e.target.select()} inputMode="decimal" className={cx(input, 'num')} />{line.unit && <span className="shrink-0 text-[0.875rem] font-medium text-sub">{line.unit}</span>}</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className={cap}>{L({ en: 'Price', hi: 'दाम', hinglish: 'Daam' })}</span>
          <span className={field}><span className="font-bold text-sub">₹</span><input autoFocus={!line.manual} aria-label={L({ en: 'Price', hi: 'दाम', hinglish: 'Daam' })} value={price} onChange={(e) => { setPrice(e.target.value); setPriceTouched(true); }} onKeyDown={keys} onFocus={(e) => e.target.select()} inputMode="decimal" className={cx(input, 'num')} /></span>
        </label>
      </div>
      <datalist id="bill-products">{app.data.products.map((p) => <option key={p.id} value={short(p.name)} />)}</datalist>
      <div className="flex gap-2 pt-1">
        <button type="button" onClick={drop} className="flex h-12 items-center gap-1.5 rounded-full border-0 bg-udh-tint px-4 text-[0.9375rem] font-semibold text-udh-deep"><Trash weight="duotone" />{L({ en: 'Remove', hi: 'हटाएँ', hinglish: 'Hatayein' })}</button>
        <span className="flex-1" />
        <button type="button" onClick={cancel} className="h-12 rounded-full border-0 bg-white px-4 text-[0.9375rem] font-semibold text-ink">{L({ en: 'Cancel', hi: 'रद्द', hinglish: 'Rehne do' })}</button>
        <button type="button" onClick={save} disabled={!ok} className="h-12 rounded-full border-0 bg-forest px-5 text-[0.9375rem] font-bold text-lime disabled:opacity-40">{L({ en: 'Save', hi: 'सेव', hinglish: 'Save' })}</button>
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
        <div key={n} className="flex flex-col gap-2 rounded-[18px] bg-[#FFF4EE] p-3">
          {/* the headline already asks it when this is the only question */}
          {(asks.length > 1 || !app.talk.line || tr(app.talk.line, app.lang) !== L(i.message)) && <span className="text-[0.875rem] font-semibold text-udh-deep">{L(i.message)}</span>}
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
  <button type="button" onClick={onClick} className="press h-11 flex-1 rounded-full border-0 bg-white px-3.5 text-[1rem] font-bold whitespace-nowrap shadow-[inset_0_0_0_1.5px_#FFD3C2]">{children}</button>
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
      <span className="mt-7 animate-in text-[1.0625rem] font-semibold text-sub-2 [animation-delay:.3s]" aria-live="polite">{label}</span>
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
