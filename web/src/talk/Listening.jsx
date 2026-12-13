import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { X, Microphone, Keyboard, PaperPlaneRight, Warning, Check } from '@phosphor-icons/react';
import { cx, Logo, Bars, Orb, PrimaryButton, CircleButton } from '../ui.jsx';
import { orbOrigin, takeOrigin, easeOut } from './orb.jsx';
import { LiveStrip } from './LiveStrip.jsx';
import { BillDraft } from './BillDraft.jsx';
import { CounterLog } from './CounterLog.jsx';

export function Listening({ app, typing, setTyping, onClose, busy, note, noteAsk }) {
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
  useLayoutEffect(() => { if (!bill && bigOrb.current) orbOrigin.from = bigOrb.current.getBoundingClientRect(); });
  // opened from the nav mic: the dark stage opens out of the mic as a circle, and the mic itself
  // grows up into the orb, so Home and the sale read as one surface, not a page swap
  const stage = useRef(null);
  useLayoutEffect(() => {
    const from = takeOrigin();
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
