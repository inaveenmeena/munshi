import { useState } from 'react';
import { Check, Backspace, MagnifyingGlass, UserPlus, CaretRight } from '@phosphor-icons/react';
import { inr } from '../lib.js';
import { cx, Sheet, PrimaryButton, Avatar } from '../ui.jsx';

export function ConfirmSheet({ app, payload, close }) {
  const done = (ok) => { close(); payload.res(ok); };
  return (
    <Sheet onClose={() => done(false)} label={payload.text}>
      <p className="m-0 px-1 pt-1 text-amount leading-snug font-semibold text-pretty">{payload.text}</p>
      <div className="grid grid-cols-2 gap-2.5">
        <PrimaryButton tone="quiet" className="h-[52px]" onClick={() => done(false)}>{app.L({ en: 'Keep', hi: 'रहने दें', hinglish: 'Rehne dein' })}</PrimaryButton>
        <PrimaryButton tone={payload.advance ? "forest" : "danger"} className="h-[52px]" onClick={() => done(true)}>{payload.yes || app.L({ en: 'Remove', hi: 'हटाएँ', hinglish: 'Hatayein' })}</PrimaryButton>
      </div>
    </Sheet>
  );
}

export const Title = ({ children, sub }) => (
  <div className="flex flex-col gap-0.5">
    <h2 className="m-0 text-title font-semibold tracking-[-.02em]">{children}</h2>
    {sub && <span className="text-meta text-sub">{sub}</span>}
  </div>
);

export const Label = ({ children, htmlFor }) => <label htmlFor={htmlFor} className="text-meta font-semibold">{children}</label>;

export const inputCls = 'h-[52px] w-full rounded-full border-0 bg-paper px-5 text-row outline-none focus-visible:outline-3 focus-visible:outline-cash';

export function Chips({ value, onChange, options, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={cx('h-11 rounded-full border-0 px-4 text-body font-semibold transition-colors', value === v ? 'bg-ink text-white' : 'bg-paper text-ink')}>{l}</button>
      ))}
    </div>
  );
}

/** The big amount readout with the underline from the design. */
export function AmountLine({ value, label }) {
  return (
    <div className="flex items-baseline gap-1 border-b-2 border-forest pb-1.5" aria-label={label} aria-live="polite">
      <span className="text-[1.75rem] font-semibold text-sub">₹</span>
      <span className="num text-[2.75rem] font-semibold tracking-[-.04em]">{Number(value || 0).toLocaleString('en-IN')}</span>
    </div>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'del'];

/** Big number pad: easier than the phone keyboard for older hands. */
export function Keypad({ value, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-3 gap-2">
      {KEYS.map((k) => (
        <button key={k} type="button" aria-label={k === 'del' ? 'Delete' : k} onClick={() => onChange(k === 'del' ? value.slice(0, -1) : value.length < 7 ? (value + k).replace(/^0+/, '') : value)}
          className="press grid h-14 place-items-center rounded-[18px] border-0 bg-paper text-title font-semibold">
          {k === 'del' ? <Backspace weight="bold" /> : k}
        </button>
      ))}
    </div>
  );
}

export function CustomerList({ app, value, onPick, limit = 6 }) {
  const { L, data } = app;
  const [q, setQ] = useState('');
  const ql = q.trim().toLowerCase();
  const list = [...data.customers].sort((a, b) => b.balance_paise - a.balance_paise).filter((c) => !ql || c.name.toLowerCase().includes(ql) || (c.note || '').toLowerCase().includes(ql)).slice(0, limit);
  const exact = data.customers.some((c) => c.name.toLowerCase() === ql);
  return (
    <div className="flex flex-col gap-2">
      <label className="flex h-[50px] items-center gap-2.5 rounded-full bg-paper px-5 text-sub focus-within:outline-3 focus-within:outline-cash">
        <MagnifyingGlass weight="bold" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L({ en: 'Say or type a name', hi: 'नाम लिखें', hinglish: 'Naam likhein' })} aria-label={L({ en: 'Customer name', hi: 'ग्राहक का नाम', hinglish: 'Grahak ka naam' })} className="min-w-0 flex-1 border-0 bg-transparent text-row text-ink outline-none" />
      </label>
      <div className="[&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line">
        {list.map((c) => (
          <button key={c.id} type="button" aria-pressed={value === c.id} onClick={() => onPick(c)} className={cx('flex w-full items-center gap-3 border-0 bg-transparent py-2.5 text-left', value === c.id && 'rounded-[16px] bg-lime-soft px-2')}>
            <Avatar name={c.name} size={40} />
            <span className="flex min-w-0 flex-1 flex-col leading-tight"><span className="truncate text-row font-semibold">{c.name}{c.note ? ` · ${c.note}` : ''}</span><span className="text-meta text-sub">{L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' })} {inr(c.balance_paise)}</span></span>
            {value === c.id ? <Check weight="bold" className="text-cash-ink" /> : <CaretRight weight="bold" className="text-faint" />}
          </button>
        ))}
        {ql.length > 1 && !exact && (
          <button type="button" onClick={() => onPick({ name: q.trim() })} className="flex w-full items-center gap-3 border-0 bg-transparent py-3 text-left text-row font-semibold">
            <span className="grid size-10 place-items-center rounded-full bg-paper text-[1.125rem]"><UserPlus weight="duotone" /></span>{L({ en: 'New customer', hi: 'नया ग्राहक', hinglish: 'Naya grahak' })}: {q.trim()}
          </button>
        )}
      </div>
    </div>
  );
}

export const digitsOf = (s) => String(s || '').replace(/\D/g, '');

export const showPhone = (p) => `+${p.slice(0, 2)} ${p.slice(2, 7)} ${p.slice(7)}`;
