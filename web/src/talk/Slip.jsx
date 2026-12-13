import { useState } from 'react';
import { X, Info, ArrowsClockwise, Warning, Check, PencilSimple, ArrowCounterClockwise, Question } from '@phosphor-icons/react';
import { TYPE, CATEGORY, tr } from '../i18n.js';
import { balanceText, inr, inrR, istToday, shortDate, billNo } from '../lib.js';
import { blockers, chooseType, dropIssues, answerAmount, priceLine } from '../saveSafety.js';
import { KIND, kindOf, cx, PrimaryButton } from '../ui.jsx';
import { Chip, SmallButton, Ask, CustomerPick } from './controls.jsx';

const ENTRY_TYPES = ['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase'];

// "Ramesh 300": the two answers, said the way a shopkeeper says them
const PERSON_TYPE = {
  credit_sale: { en: 'Gave udhaar', hi: 'उधार दिया', hinglish: 'Udhaar diya', ta: 'கடன் கொடுத்தது' },
  collection: { en: 'Got paid', hi: 'पैसे आए', hinglish: 'Paise aaye', ta: 'பணம் வந்தது' },
};

/** What will be (or was) written. Asks right on the slip, and saves itself once nothing is missing. */
export function Slip({ c, app }) {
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
  if (['credit_sale', 'collection'].includes(p.type) && a && p.customer?.status === 'matched' && !blk.includes('type')) {
    const before = p.customer.balance_paise ?? 0;
    const after = c.afterBalance ?? before + (p.type === 'collection' ? -a : a);
    effect = balanceText(t, before) + ' → ' + balanceText(t, after);
  }
  else if (p.type === 'expense' && a) effect = L(CATEGORY[p.category] || CATEGORY.other);
  else if (isStock && p.product) effect = `${p.product.name.split(' (')[0]}: ${p.product.quantity_now ?? '?'} → ${c.state === 'saved' ? c.stockAfter : p.type === 'stock_set' ? p.quantity : (p.product.quantity_now ?? 0) + (p.quantity ?? 0)} ${p.unit || p.product.unit}`;
  else if (p.type === 'reverse') effect = L({ en: 'The original stays in the record', hi: 'मूल एंट्री रिकॉर्ड में रहेगी', hinglish: 'Original entry record mein rahegi' });

  return (
    <div className={cx('mx-4 flex animate-in flex-col gap-3 rounded-[28px] bg-white px-4 py-3.5 shadow-card', c.state === 'cancelled' && 'opacity-50')}>
      <div className="flex items-center gap-3">
        <span className="grid size-[42px] shrink-0 place-items-center rounded-[15px] text-[1.125rem]" style={{ background: meta.tint, color: meta.fg }} aria-hidden="true"><meta.Icon weight="duotone" /></span>
        <div className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-[1.0625rem] font-bold">{(!p.type || blk.includes('type')) && who ? who : <>{title}{who ? ` · ${who}` : ''}</>}</span>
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
          {i.field === 'customer' ? <CustomerPick app={app} p={p} onPick={(x) => set(() => { const heard = p.customer?.status === 'new' ? p.customer.name : p.customer?.heard; p.customer = x.id ? { ...pickMatched(x), heard } : { status: 'new', name: x.name }; dropIssues(p, 'customer'); })} />
            : i.field === 'amount' ? (
              <>
                {i.options?.length > 0 && <div className="flex gap-1.5">{i.options.map((v) => <Chip key={v} onClick={() => set(() => answerAmount(p, v))}>{['reply_review', 'collection_exceeds'].includes(i.code) ? t('save') + ' ' : ''}{inrR(v)}</Chip>)}</div>}
                <Ask key={`${i.code}-${i.line}`} label={i.code === 'bill_total_missing' ? L({ en: 'Bill total', hi: 'बिल का कुल', hinglish: 'Bill ka total' }) : i.line != null ? L({ en: 'Price of this item', hi: 'इस चीज़ का दाम', hinglish: 'Is cheez ka daam' }) : t('amount')} prefix="₹" inputMode="decimal" onSubmit={(v) => { const x = Number(v); if (x > 0) set(() => answerAmount(p, x)); }} />
              </>
            ) : i.field === 'type' ? (
              <div className="flex flex-wrap gap-1.5">{(i.options || ENTRY_TYPES).map((ty) => <Chip key={ty} onClick={() => set(() => { chooseType(p, ty); })}>{i.options ? L(PERSON_TYPE[ty] || TYPE[ty]) : L(TYPE[ty])}</Chip>)}</div>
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
