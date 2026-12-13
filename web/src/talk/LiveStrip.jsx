import { useLayoutEffect, useRef } from 'react';
import { inrR } from '../lib.js';
import { cx, Bars, Orb, BigMoney } from '../ui.jsx';
import { orbOrigin, easeOut } from './orb.jsx';

/** The orb, small, at the head of the live strip: it flies in from where it was last seen. */
function StripOrb({ on, listening }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current; const from = orbOrigin.from; orbOrigin.from = null;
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
export function LiveStrip({ app, bill, listening, busy, reviewing }) {
  const { L, t } = app;
  const last = [...app.talk.feed].reverse().find((f) => f.kind === 'user');
  const hearing = app.hearing || [];
  const total = app.billTotal(bill) + app.billTotal({ lines: hearing });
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
          <span className={cx('line-clamp-2 min-h-[2.75em] text-[0.9375rem] leading-snug font-semibold', listening && app.live ? 'text-white' : 'text-white/80')} dir="auto">
            {heard}{listening && <span className="ml-0.5 inline-block h-[15px] w-0.5 bg-lime align-[-2px]" style={{ animation: 'm-blink 1s infinite' }} />}
          </span>
        )}
      </span>
      <span className="relative flex shrink-0 flex-col items-end">
        <span className="text-[0.8125rem] font-semibold text-white/80">{L({ en: 'Total', hi: 'टोटल', hinglish: 'Total' })} · {L({ en: `${count} ${count === 1 ? 'item' : 'items'}`, hi: `${count} सामान`, hinglish: `${count} ${count === 1 ? 'item' : 'items'}` })}</span>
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
