import { useState, useEffect } from 'react';
import { Microphone, Check, Plus, Minus, WarningCircle } from '@phosphor-icons/react';
import { readNum, show, startLine, stepQty, finish } from '../lineMath.js';
import { inrR } from '../lib.js';
import { PM, cx, PrimaryButton } from '../ui.jsx';
import { orbOrigin } from './orb.jsx';
import { UNIT_L, LineEditor } from './LineEditor.jsx';
import { CustomerPick } from './controls.jsx';

/**
 * The bill being spoken: each sentence adds its items here. A price is fixed with a tap, one
 * way of paying covers the whole bill, and "Lodge bill" (below) writes it as one sale.
 */
export function BillDraft({ app, bill, reviewing, onEditing }) {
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
            ? <span className={cx('text-[1.0625rem] font-bold', !heard && 'bill-ink', l.check && 'text-warn-ink')}>{money(l.amount)}</span>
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
  const editor = (l) => edit === l.id && <LineEditor key={l.id} app={app} line={l} onDone={() => setEdit(null)} onRemove={() => remove(l)} />;
  const rest = bill.lines;
  return (
    <section aria-label={L({ en: 'Bill being written', hi: 'चालू बिल', hinglish: 'Chaalu bill' })} className="bill-card flex shrink-0 flex-col gap-2 p-2 text-ink">
      {/* while a line is open, room below so even the last row can rise to the top */}
      <ul className={cx('m-0 flex list-none flex-col', edit ? 'pb-36' : '')}>
        {/* one row per place on the bill: a line heard while speaking firms up in the same row */}
        {[...rest.map((l) => ({ l, heard: false })), ...hearing.map((l) => ({ l, heard: true }))].map(({ l, heard }, i) => (
          <li key={i} className="bill-row" aria-live={heard ? 'polite' : undefined}>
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
        <button type="button" onClick={(e) => { orbOrigin.from = e.currentTarget.getBoundingClientRect(); app.onMic(); }} aria-label={L({ en: 'Say more items', hi: 'और सामान बोलिए', hinglish: 'Aur samaan boliye' })} className="press grid size-[56px] shrink-0 place-items-center rounded-full border-0 bg-paper text-[1.375rem] text-forest"><Microphone weight="fill" /></button>
      </div>
    </footer>
  );
}
