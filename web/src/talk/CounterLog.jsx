import { CaretRight, ArrowCounterClockwise } from '@phosphor-icons/react';
import { TYPE } from '../i18n.js';
import { inr, inrR } from '../lib.js';
import { KIND, kindOf, cx } from '../ui.jsx';

// Everything saved while the mic stayed open, newest first. Each line carries the one fix a
// guess may need: Cash <-> UPI on a sale, "Paise aaye?" on an udhaar written from a name and
// an amount, and Undo. Nothing here asks; it is all after the fact.
export function CounterLog({ app, log }) {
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
