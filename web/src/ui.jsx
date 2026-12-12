// Munshi UI kit: the small set of parts every screen is built from.
// Visual source: the Munshi v4 Claude Design handoff.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ArrowLeft, X, Check, Money, Scan, Handshake, ArrowDownLeft, Receipt, Package, ArrowCounterClockwise, Minus, Plus } from '@phosphor-icons/react';

export const cx = (...a) => a.filter(Boolean).join(' ');
/** One list row for every list in the app: 64px tall, 12px gaps. Titles text-row semibold, second lines text-meta sub, amounts text-amount bold. */
export const ROW = 'flex min-h-[64px] w-full items-center gap-3 border-0 bg-transparent py-3 text-left';
// Whole rupees print as "1,250"; anything with paise keeps them ("10.50"), so a 30-paise
// drawer gap never reads as "Short by ₹0".
export const digits = (paise) => {
  const p = Math.round(Math.abs(paise || 0));
  return p % 100 ? (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : (p / 100).toLocaleString('en-IN');
};
export const R = (paise) => '₹' + digits(paise);

// ---------------------------------------------------------------- money meaning
/** How a sale was paid. Colour is never alone: every use also shows the word and an icon. */
export const PM = {
  cash: { key: 'cash', l: { en: 'Cash', hi: 'नकद', hinglish: 'Cash', ta: 'பணம்' }, bg: 'var(--color-cash)', tint: 'var(--color-cash-tint)', fg: 'var(--color-cash-ink)', dot: 'var(--color-cash-dot)', Icon: Money },
  upi: { key: 'upi', l: { en: 'UPI', hi: 'UPI', hinglish: 'UPI', ta: 'UPI' }, bg: 'var(--color-upi)', tint: 'var(--color-upi-tint)', fg: 'var(--color-upi-ink)', dot: 'var(--color-upi-dot)', Icon: Scan },
  udhaar: { key: 'udhaar', l: { en: 'Udhaar', hi: 'उधार', hinglish: 'Udhaar', ta: 'கடன்' }, bg: 'var(--color-udh)', tint: 'var(--color-udh-tint)', fg: 'var(--color-udh-ink)', dot: 'var(--color-udh-dot)', Icon: Handshake },
};
const NEUTRAL = { tint: 'var(--color-paper)', fg: 'var(--color-ink)' };
/** Every ledger entry, by what it means for the shop. */
export const KIND = {
  cash: { ...PM.cash, sign: '+', amt: 'var(--color-cash-ink)' },
  upi: { ...PM.upi, sign: '+', amt: 'var(--color-cash-ink)' },
  udhaar: { ...PM.udhaar, sign: '+', amt: 'var(--color-udh-ink)' },
  got: { key: 'got', l: { en: 'Got back', hi: 'वापस मिला', hinglish: 'Wapas mila', ta: 'திரும்ப வந்தது' }, tint: 'var(--color-cash-tint)', fg: 'var(--color-cash-ink)', Icon: ArrowDownLeft, sign: '+', amt: 'var(--color-cash-ink)' },
  exp: { key: 'exp', l: { en: 'Expense', hi: 'खर्चा', hinglish: 'Kharcha', ta: 'செலவு' }, ...NEUTRAL, Icon: Receipt, sign: '−', amt: 'var(--color-ink)' },
  stock: { key: 'stock', l: { en: 'Stock bought', hi: 'माल ख़रीदा', hinglish: 'Maal kharida', ta: 'சரக்கு வாங்கியது' }, tint: 'var(--color-lime-soft)', fg: 'var(--color-forest)', Icon: Package, sign: '−', amt: 'var(--color-ink)' },
  rev: { key: 'rev', l: { en: 'Reversed', hi: 'वापस लिया', hinglish: 'Wapas liya', ta: 'திரும்பியது' }, ...NEUTRAL, Icon: ArrowCounterClockwise, sign: '', amt: 'var(--color-faint)' },
};
export function kindOf(x) {
  if (x.type === 'reversal' || x.reversed_by_id) return 'rev';
  if (x.type === 'cash_sale') return x.payment_mode === 'upi' ? 'upi' : 'cash';
  return { credit_sale: 'udhaar', collection: 'got', expense: 'exp', stock_purchase: 'stock' }[x.type] || 'rev';
}
/** Which pay-mode bucket a sale counts in, or null for non-sales. */
export const payOf = (x) => (x.type === 'cash_sale' ? (x.payment_mode === 'upi' ? 'upi' : 'cash') : x.type === 'credit_sale' ? 'udhaar' : null);
export const live = (x) => x.type !== 'reversal' && !x.reversed_by_id;

// ---------------------------------------------------------------- brand
export function Logo({ white = false, className = 'h-[22px]', alt = 'Munshi' }) {
  return <img src={white ? '/brand/munshi-logo-white.png' : '/brand/munshi-logo.png'} alt={alt} className={cx('block w-auto', className)} />;
}

/** Five lime bars: the voice mark used on the mic. */
export function Bars({ live: on = false, color = 'var(--color-forest)', heights = [9, 17, 24, 14, 8], w = 3.5 }) {
  return (
    <span className="flex items-center gap-[3px]" aria-hidden="true">
      {heights.map((h, i) => (
        <span key={i} className="rounded-sm" style={{ width: w, height: h, background: color, transformOrigin: 'center', animation: on ? `m-wave ${[0.6, 0.8, 0.7, 0.9, 0.65][i % 5]}s ${-i * 0.15}s infinite ease-in-out` : 'none' }} />
      ))}
    </span>
  );
}

// ---------------------------------------------------------------- layout
export function Card({ className, children, as: As = 'div', ...rest }) {
  return <As className={cx('mx-4 rounded-[20px] bg-white px-4 py-1 shadow-card', className)} {...rest}>{children}</As>;
}
/** Rows inside a card, hairline between them. */
export function Rows({ children, className }) {
  return <div className={cx('[&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line', className)}>{children}</div>;
}
export function CircleButton({ label, onClick, children, className, dark = false, ...rest }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} {...rest}
      className={cx('grid size-11 shrink-0 place-items-center rounded-full border-0 text-title shadow-card', dark ? 'bg-white/10 text-white shadow-none' : 'bg-white text-ink', className)}>
      {children}
    </button>
  );
}
/** Back/close button plus a title, for pushed screens. */
export function TopBar({ title, onBack, back = 'Back', close = false, right }) {
  return (
    <div className="flex items-center gap-3 px-5 pt-1">
      <CircleButton label={back} onClick={onBack}>{close ? <X weight="bold" /> : <ArrowLeft weight="bold" />}</CircleButton>
      <h1 className="m-0 min-w-0 flex-1 truncate text-amount font-semibold">{title}</h1>
      {right}
    </div>
  );
}
export function PageTitle({ children, right }) {
  return (
    <div className="flex items-center justify-between gap-3 px-6 pt-2.5">
      <h1 className="m-0 text-head leading-[1.1] font-semibold tracking-[-.035em]">{children}</h1>
      {right}
    </div>
  );
}
export function SectionLabel({ children, className }) {
  return <h2 className={cx('m-0 px-6 pt-5 pb-1.5 text-body font-semibold text-sub', className)}>{children}</h2>; // sentence case: capitals mean nothing in Devanagari or Tamil
}
/** A big rupee figure: small lime ₹, large digits. */
export function BigMoney({ paise, size = 58, symbolColor = 'var(--color-lime)', className, children }) {
  return (
    <div className={cx('num flex items-start gap-1', className)}>
      <span className="font-semibold" style={{ fontSize: `${(size * 0.48) / 16}rem`, color: symbolColor, marginTop: `${(size * 0.16) / 16}rem` }}>₹</span>
      <span className="font-semibold tracking-[-.02em]" style={{ fontSize: `${size / 16}rem`, lineHeight: 1.1 }}>{children ?? digits(paise)}</span>
    </div>
  );
}

/** The one summary panel for every tab but Home (Home alone keeps the dark green "today" hero). */
export function Summary({ label, amount, symbol = 'var(--color-forest)', title, sub, stats, children, className }) {
  return (
    <section className={cx('mx-4 mt-3.5 flex animate-in flex-col gap-4 rounded-[20px] bg-white p-5 shadow-tile', className)}>
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-body font-semibold text-sub">{label}</h2>
        {amount != null && <BigMoney paise={amount} size={44} symbolColor={symbol} />}
        {title && <p className="m-0 text-title leading-tight font-semibold tracking-[-.02em] text-balance">{title}</p>}
        {sub && <span className="text-meta text-sub">{sub}</span>}
      </div>
      {stats && (
        <div className="flex gap-4 border-t border-line pt-3.5">
          {stats.map(([l, v, color], i) => (
            <span key={i} className={cx('flex flex-1 flex-col gap-0.5 leading-tight', i > 0 && 'border-l border-line pl-4')}>
              <span className="text-meta text-sub">{l}</span>
              <span className="num text-amount font-semibold" style={color ? { color } : undefined}>{v}</span>
            </span>
          ))}
        </div>
      )}
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- buttons
// Three button heights only: 58 for the main action of a screen (the default), 52 for actions inside a card or sheet, 44 for small ones.
export function PrimaryButton({ children, className, tone = 'forest', ...rest }) {
  const t = { forest: 'bg-forest text-lime', lime: 'bg-lime text-forest', white: 'bg-white text-ink shadow-card', ink: 'bg-ink text-white', quiet: 'bg-paper text-ink', danger: 'bg-err-tint text-err', soft: 'bg-cash-tint text-cash-ink' }[tone];
  return (
    <button type="button" {...rest}
      className={cx('press flex h-[58px] items-center justify-center gap-2 rounded-full border-0 px-5 text-amount font-semibold disabled:bg-off disabled:text-sub disabled:shadow-none', t, className)}>
      {children}
    </button>
  );
}
export function Pill({ on = false, children, className, dot, ...rest }) {
  return (
    <button type="button" aria-pressed={on} {...rest}
      className={cx('flex h-10 items-center gap-1.5 rounded-full border-0 px-4 text-body font-semibold transition-colors', on ? 'bg-ink text-white' : 'bg-white text-ink shadow-card', className)}>
      {dot && <span className="size-2 rounded-full" style={{ background: dot }} />}
      {children}
    </button>
  );
}

/** A pill track with a sliding white thumb. options: [[value, label], ...] */
export function Segmented({ value, onChange, options, label, className }) {
  const i = Math.max(0, options.findIndex((o) => o[0] === value));
  const n = options.length;
  return (
    <div role="radiogroup" aria-label={label} className={cx('relative mx-4 grid h-12 rounded-full bg-well p-1', className)} style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
      <span aria-hidden="true" className="absolute top-1 bottom-1 left-1 rounded-full bg-white shadow-[0_2px_8px_rgba(15,31,23,.1)] transition-transform duration-[350ms] ease-[var(--ease-out-soft)]"
        style={{ width: `calc((100% - 8px) / ${n})`, transform: `translateX(${i * 100}%)` }} />
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}
          className={cx('relative border-0 bg-transparent text-body font-semibold', v === value ? 'text-ink' : 'text-sub')}>{l}</button>
      ))}
    </div>
  );
}

export function Stepper({ value, onDec, onInc, onSet, prefix, label, labelDec = 'Less', labelInc = 'More', minW = 56 }) {
  return (
    <div className="flex h-[46px] items-center gap-0.5 rounded-full bg-paper px-[3px]">
      <button type="button" aria-label={labelDec} onClick={onDec} className="grid size-10 place-items-center rounded-full border-0 bg-white text-body"><Minus weight="bold" /></button>
      {onSet ? (
        // typeable too: twelve ₹100 notes should not take twelve taps
        <label className="num flex items-center justify-center rounded-lg text-body font-semibold focus-within:outline-2 focus-within:outline-cash" style={{ minWidth: minW }}>
          {prefix}<input inputMode="numeric" aria-label={label} value={value} onFocus={(e) => e.target.select()} onChange={(e) => onSet(Number(e.target.value.replace(/\D/g, '').slice(0, 5)) || 0)}
            className="num min-w-0 border-0 bg-transparent p-0 text-center font-semibold outline-none" style={{ width: minW - (prefix ? 12 : 0) }} />
        </label>
      ) : <span className="num text-center text-body font-semibold" style={{ minWidth: minW }}>{value}</span>}
      <button type="button" aria-label={labelInc} onClick={onInc} className="grid size-10 place-items-center rounded-full border-0 bg-forest text-body text-white"><Plus weight="bold" /></button>
    </div>
  );
}

export function Switch({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={cx('relative h-[30px] w-[50px] shrink-0 rounded-full border-0 transition-colors', checked ? 'bg-forest' : 'bg-line-2')}>
      <span className={cx('absolute top-[3px] left-[3px] size-6 rounded-full bg-white shadow transition-transform', checked && 'translate-x-5')} />
    </button>
  );
}

// ---------------------------------------------------------------- people
const AV = ['#FFE0D2', '#DDF1E6', '#E7E4FF', '#EDF8DA', '#F3EBD9'];
export const initials = (n = '') => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '·';
export const avatarTint = (s = '') => AV[[...s].reduce((a, ch) => a + ch.charCodeAt(0), 0) % AV.length];
export function Avatar({ name, size = 44, dot, ring, className }) {
  return (
    <span className={cx('relative grid shrink-0 place-items-center rounded-full font-semibold text-forest', className)}
      style={{ width: size, height: size, background: avatarTint(name), fontSize: size * 0.34, boxShadow: ring ? `0 0 0 2px #fff, 0 0 0 4px ${ring}` : undefined }} aria-hidden="true">
      {initials(name)}
      {dot && <span className="absolute right-0 bottom-0 size-[11px] rounded-full shadow-[0_0_0_2px_#fff]" style={{ background: dot }} />}
    </span>
  );
}
/** Round tinted icon plate for list rows. */
export function Plate({ k, size = 40, radius = 14 }) {
  const m = KIND[k] || KIND.rev;
  const I = m.Icon;
  return <span className="grid shrink-0 place-items-center text-[1.125rem]" style={{ width: size, height: size, borderRadius: radius, background: m.tint, color: m.fg }} aria-hidden="true"><I weight="duotone" /></span>;
}

// ---------------------------------------------------------------- sheet
/** Bottom sheet: scrim, handle, Escape or scrim tap closes. */
export function Sheet({ onClose, label, children, className }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="fixed inset-0 z-40 mx-auto max-w-[480px]">
      <div className="absolute inset-0 animate-fade bg-[rgba(10,20,15,.35)]" onClick={onClose} aria-hidden="true" />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label}
        className={cx('absolute inset-x-0 bottom-0 flex max-h-[90dvh] animate-sheet flex-col gap-3.5 overflow-y-auto rounded-t-[24px] bg-white px-5 pt-3.5 pb-[max(24px,env(safe-area-inset-bottom))] outline-none', className)}>
        <span className="h-1 w-[38px] shrink-0 self-center rounded-sm bg-line-2" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- toast
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
/** One toast at a time, top of the screen: a check, the message, and Undo / Edit when they apply. */
export function Toaster({ children, labels = { undo: 'Undo', edit: 'Edit' } }) {
  const [t, setT] = useState(null);
  const timer = useRef(null);
  const show = useCallback((x) => {
    const v = typeof x === 'string' ? { text: x } : x;
    clearTimeout(timer.current);
    setT({ ...v, id: Math.random() });
    timer.current = setTimeout(() => setT(null), v.timeout || (v.undo ? 6000 : Math.max(2400, String(v.text).length * 60)));
  }, []);
  const act = (fn) => { clearTimeout(timer.current); setT(null); fn(); };
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 top-[max(12px,env(safe-area-inset-top))] z-50 mx-auto max-w-[480px] px-4">
        {t && (
          <div key={t.id} className="pointer-events-auto flex min-h-[52px] items-center gap-2.5 rounded-[20px] bg-ink py-1.5 pr-1.5 pl-4 text-body font-semibold text-white shadow-toast">
            <span className={cx('grid size-[26px] shrink-0 place-items-center rounded-full text-meta', t.error ? 'bg-err text-white' : 'bg-lime text-forest')}>{t.error ? '!' : <Check weight="bold" />}</span>
            <span className="min-w-0 flex-1 py-1 leading-tight">{t.text}{t.sub && <span className="block text-meta font-medium text-white/70">{t.sub}</span>}</span>
            {t.edit && <button type="button" onClick={() => act(t.edit)} className="h-[42px] shrink-0 rounded-full border-0 bg-white/10 px-3.5 text-body font-semibold text-white">{labels.edit}</button>}
            {t.undo && <button type="button" onClick={() => act(t.undo)} className="h-[42px] shrink-0 rounded-full border-0 bg-lime px-5 text-body font-semibold text-forest">{labels.undo}</button>}
          </div>
        )}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------------------------------------------------------------- motion helpers
/** Counts up to a number with an ease-out, like the design's sales total. */
export function useCountUp(to, dur = 1000) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setV(to); from.current = to; return undefined; }
    const start = from.current; const t0 = performance.now(); let raf;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
      const cur = Math.round(start + (to - start) * e);
      setV(cur); from.current = cur;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, dur]);
  return v;
}

/** Smooth path through points scaled to a w×h box. */
// max: share one scale between two lines; slots: the line spans only the first vals.length of slots
export function sparkPath(vals, w = 300, h = 64, { max, slots = vals.length } = {}) {
  const mx = Math.max(1, max ?? Math.max(...vals));
  const pts = vals.map((v, i) => [slots > 1 ? (i * w) / (slots - 1) : w, h - 4 - (v / mx) * (h - 10)]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1]; const [x1, y1] = pts[i]; const c = (x0 + x1) / 2; d += ` C${c},${y0} ${c},${y1} ${x1},${y1}`; }
  const [ex, ey] = pts[pts.length - 1];
  return { d, area: `${d} L${ex},${h} L0,${h} Z`, endX: ex, endY: ey };
}

/** The pop-in check used on "sale saved" and "day closed". */
export function CheckBurst({ bg = 'var(--color-cash)', ink = '#fff', size = 112, glow }) {
  return (
    <div className="grid animate-pop place-items-center rounded-full" style={{ width: size, height: size, background: bg, boxShadow: glow || `0 20px 40px -14px ${bg}` }}>
      <svg width={size * 0.46} height={size * 0.46} viewBox="0 0 24 24" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 12.5l4.5 4.5L19 7.5" style={{ strokeDasharray: 40, animation: 'm-draw .45s .35s ease-out both' }} />
      </svg>
    </div>
  );
}

/** The listening orb: three morphing, rotating lime blobs around the mic. */
export function Orb({ on, children, size = 200 }) {
  const spin = (s, rev) => ({ animation: on ? `spin ${s}s linear infinite${rev ? ' reverse' : ''}` : 'none' });
  const morph = (s, d = 0) => ({ animation: on ? `m-morph ${s}s ease-in-out infinite ${d}s` : 'none', borderRadius: '50%' });
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size, transition: 'width .5s var(--ease-out-soft), height .5s var(--ease-out-soft)' }}>
      <span className="absolute inset-0" style={spin(14)}><span className="absolute inset-0" style={{ ...morph(7), background: 'radial-gradient(circle at 30% 30%,rgba(197,242,122,.5),rgba(197,242,122,.06) 70%)' }} /></span>
      <span className="absolute inset-5" style={spin(9, true)}><span className="absolute inset-0" style={{ ...morph(5, -2), background: 'radial-gradient(circle at 70% 30%,rgba(61,214,140,.8),rgba(23,168,107,.2) 72%)' }} /></span>
      <span className="absolute inset-[42px]" style={spin(6)}><span className="absolute inset-0" style={{ ...morph(4, -1), background: 'radial-gradient(circle at 40% 35%,#EAFFC4,#C5F27A 55%,#8FCB45)', boxShadow: '0 0 50px rgba(197,242,122,.5)' }} /></span>
      <span className="relative grid size-[62px] place-items-center rounded-full bg-forest shadow-[0_8px_20px_-6px_rgba(0,0,0,.45)]">{children}</span>
    </div>
  );
}

/** Text field in a white pill, the design's search/input shape. */
export function Field({ icon, className, inputRef, ...rest }) {
  return (
    <label className={cx('mx-4 flex h-[50px] items-center gap-2.5 rounded-full bg-white px-5 text-sub shadow-card focus-within:outline-3 focus-within:outline-cash', className)}>
      {icon}
      <input ref={inputRef} className="min-w-0 flex-1 border-0 bg-transparent text-row text-ink outline-none placeholder:text-sub" {...rest} />
    </label>
  );
}

export function Empty({ icon, title, sub, children }) {
  return (
    <div className="flex flex-col items-center gap-2 px-8 py-12 text-center text-sub">
      <span className="text-[2.5rem] text-forest">{icon}</span>
      <span className="text-amount font-semibold text-ink">{title}</span>
      {sub && <span className="text-body text-pretty">{sub}</span>}
      {children}
    </div>
  );
}

export { Check };
