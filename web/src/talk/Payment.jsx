import { inrR } from '../lib.js';
import { dropIssues } from '../saveSafety.js';
import { PM } from '../ui.jsx';

/** "How did they pay?" — the three big buttons from the design, when the mode was not said. */
export function PayPanel({ c, app }) {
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
