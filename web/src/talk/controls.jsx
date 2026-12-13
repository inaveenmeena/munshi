import { useState } from 'react';
import { CaretRight, UserPlus, MagnifyingGlass } from '@phosphor-icons/react';
import { balanceText } from '../lib.js';
import { Avatar } from '../ui.jsx';

export const Chip = ({ children, onClick }) => (
  <button type="button" onClick={onClick} className="press h-11 flex-1 rounded-full border-0 bg-white px-3.5 text-[1rem] font-bold whitespace-nowrap shadow-[inset_0_0_0_1.5px_var(--color-warn-line)]">{children}</button>
);

export const SmallButton = ({ label, onClick, children }) => (
  <button type="button" aria-label={label} onClick={onClick} className="grid size-12 shrink-0 place-items-center rounded-full border-0 bg-paper text-[1.125rem]">{children}</button>
);

export function Ask({ label, prefix, inputMode, onSubmit }) {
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
export function CustomerPick({ app, p, onPick }) {
  const { L, data } = app;
  const [q, setQ] = useState(p.customer?.status === 'new' ? p.customer.name : '');
  const cands = p.customer?.fuzzy ? [p.customer] : p.customer?.status === 'ambiguous' ? p.customer.candidates.map((c) => ({ ...c, balance_paise: data.customers.find((x) => x.id === c.id)?.balance_paise ?? 0 })) : [];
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
            <span className="flex min-w-0 flex-1 flex-col leading-tight"><span className="text-[1rem] font-semibold">{c.name}{c.note ? ` · ${c.note}` : ''}</span><span className="text-[0.875rem] text-sub">{balanceText(app.t, c.balance_paise)}</span></span>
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
