import { useState, useEffect, useRef } from 'react';
import { Check, Trash, Plus, Minus } from '@phosphor-icons/react';
import { UNITS, UNIT_LIST, readNum, show, startLine, change, stepQty, changeUnit, finish } from '../lineMath.js';
import { cx } from '../ui.jsx';

const FRACTION = { 0.25: '¼', 0.5: '½', 0.75: '¾' };

export const UNIT_L = {
  kg: { en: 'kg', hi: 'किलो', hinglish: 'kilo' }, g: { en: 'g', hi: 'ग्राम', hinglish: 'gram' },
  litre: { en: 'litre', hi: 'लीटर', hinglish: 'litre' }, ml: { en: 'ml', hi: 'ml', hinglish: 'ml' },
  packet: { en: 'packet', hi: 'पैकेट', hinglish: 'packet' }, piece: { en: 'piece', hi: 'पीस', hinglish: 'piece' }, dozen: { en: 'dozen', hi: 'दर्जन', hinglish: 'darjan' },
};

/**
 * One bill line, put right in place. It reads like a receipt row: Samaan, Kitna, Rate, and the
 * line's Kul underneath. Any two of Kitna, Rate and Kul fill the third (lineMath.js), the field
 * that was worked out is marked, and the sum is spelled out so the shopkeeper can check it.
 */
export function LineEditor({ app, line, onDone, onRemove }) {
  const { L } = app;
  const short = (x) => String(x || '').split(' (')[0];
  const products = app.data.products;
  const [nm, setNm] = useState(short(line.name));
  // the stock list knows the latest price; the line may carry an older copy of the product
  const [f, setF] = useState(() => startLine(line, products.find((p) => p.id === line.product?.id) || line.product));
  const [suggest, setSuggest] = useState(false);
  const box = useRef(null);
  // keep the line being changed in view: its row at the top, the editor under it
  // (after the orb and panel have made room, so the measurement holds), just under the sticky header
  useEffect(() => {
    const t = setTimeout(() => {
      const li = box.current?.closest('li'); const card = box.current?.closest('.bill-card');
      const sc = card?.parentElement; const head = card?.querySelector('header');
      if (!li || !sc) return;
      const below = (head ? head.getBoundingClientRect().bottom : sc.getBoundingClientRect().top) + 6;
      sc.scrollBy({ top: li.getBoundingClientRect().top - below, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, 380);
    return () => clearTimeout(t);
  }, []);

  const lower = nm.trim().toLowerCase();
  const matches = lower && suggest
    ? products.filter((p) => short(p.name).toLowerCase() !== lower && [p.name, ...(p.aliases || [])].some((x) => String(x).toLowerCase().includes(lower))).slice(0, 4)
    : [];
  const pick = (p) => {
    setNm(short(p.name)); setSuggest(false);
    setF((s) => { const u = { ...s, unit: p.unit || s.unit }; return p.price && !readNum(s.rate) ? change(u, 'rate', show(p.price)) : u; });
  };

  const q = readNum(f.qty); const r = readNum(f.rate); const a = readNum(f.amount);
  const done = finish(f);
  const ok = nm.trim().length > 0 && !!done;
  const u = f.unit; const ul = u ? L(UNIT_L[u] || { en: u, hi: u, hinglish: u }) : '';
  const picks = UNITS[u]?.picks || [];

  const save = () => {
    if (!ok) return;
    const typed = nm.trim();
    const match = products.find((p) => short(p.name).toLowerCase() === typed.toLowerCase());
    app.editBill(() => {
      if (typed !== short(line.name)) { line.product = match || null; line.name = match ? match.name : typed; }
      delete line.items; // a lot priced together becomes one line once it is edited
      Object.assign(line, done);
      line.check = false; line.learned = false; line.manual = false;
    });
    onDone();
  };
  const cancel = () => { if (line.manual) onRemove(); else onDone(); };
  const keys = (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') cancel(); };

  // stacked: the label sits over its control, so every control gets the whole width
  const row = 'flex flex-col gap-1.5 py-2.5';
  const cap = 'px-0.5 text-[0.875rem] font-semibold text-sub';
  const box2 = 'flex h-12 min-w-0 items-center gap-1 rounded-[14px] bg-white px-3 focus-within:outline-3 focus-within:outline-cash';
  const input = 'num min-w-0 flex-1 border-0 bg-transparent text-[1.0625rem] font-semibold text-ink outline-none';
  const autoBox = (k) => (f.auto === k ? 'bg-cash-tint' : 'bg-white');
  const autoTag = (k) => f.auto === k && <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[0.75rem] font-bold text-cash-ink">{L({ en: 'auto', hi: 'अपने आप', hinglish: 'auto' })}</span>;
  const step = (dir) => setF((s) => stepQty(s, dir));
  const fmt = (n) => (n == null ? '' : FRACTION[n] || show(n));

  return (
    <div ref={box} className="editor-in mt-1 mb-2 flex flex-col rounded-[20px] bg-paper px-3 pt-1 pb-3 shadow-[inset_0_0_0_2px_var(--color-lime)]" role="group" aria-label={L({ en: 'Edit this line', hi: 'यह लाइन बदलें', hinglish: 'Yeh line badlein' })}>
      {/* Samaan */}
      <div className={row}>
        <label htmlFor={`ln-${line.id}`} className={cap}>{L({ en: 'Item', hi: 'सामान', hinglish: 'Samaan' })}</label>
        <span className={box2}>
          <input id={`ln-${line.id}`} autoFocus={line.manual} value={nm} onChange={(e) => { setNm(e.target.value); setSuggest(true); }} onKeyDown={keys} autoComplete="off" className={cx(input, 'font-bold')} placeholder={L({ en: 'e.g. Cheeni', hi: 'जैसे चीनी', hinglish: 'jaise Cheeni' })} />
        </span>
        {matches.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="listbox" aria-label={L({ en: 'Items in your stock', hi: 'आपके माल में', hinglish: 'Aapke maal mein' })}>
            {matches.map((p) => (
              <button key={p.id} type="button" role="option" aria-selected="false" onClick={() => pick(p)} className="press flex h-10 items-center gap-1.5 rounded-full border-0 bg-white px-3 text-[0.9375rem] font-semibold text-ink shadow-card">
                {short(p.name)}{p.price ? <span className="num font-medium text-sub">₹{show(p.price)}/{p.unit}</span> : null}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Kitna: −/+ by the unit's step, quick picks, the unit itself */}
      <div className={cx(row, 'border-t border-line-2')}>
        <label htmlFor={`lq-${line.id}`} className={cap}>{L({ en: 'Qty', hi: 'मात्रा', hinglish: 'Kitna' })}</label>
        <div className="flex min-w-0 items-center gap-1.5">
          <button type="button" onClick={() => step(-1)} aria-label={L({ en: 'Less', hi: 'कम', hinglish: 'Kam' })} className="press grid size-12 shrink-0 place-items-center rounded-[14px] border-0 bg-white text-[1.125rem] text-ink"><Minus weight="bold" /></button>
          <span className={cx(box2, 'flex-1 justify-center px-2')}>
            <input id={`lq-${line.id}`} value={f.qty} onChange={(e) => setF((s) => change(s, 'qty', e.target.value))} onKeyDown={keys} onFocus={(e) => e.target.select()} inputMode="decimal" className={cx(input, 'w-0 text-center')} placeholder="—" />
          </span>
          <button type="button" onClick={() => step(1)} aria-label={L({ en: 'More', hi: 'ज़्यादा', hinglish: 'Zyada' })} className="press grid size-12 shrink-0 place-items-center rounded-[14px] border-0 bg-white text-[1.125rem] text-ink"><Plus weight="bold" /></button>
          <select value={u} onChange={(e) => setF((s) => changeUnit(s, e.target.value))} aria-label={L({ en: 'Unit', hi: 'इकाई', hinglish: 'Unit' })}
            className="h-12 shrink-0 appearance-none rounded-[14px] border-0 bg-white px-2.5 text-center text-[0.9375rem] font-semibold text-ink outline-none focus-visible:outline-3 focus-visible:outline-cash">
            {!u && <option value="">—</option>}
            {[...new Set([u, ...UNIT_LIST].filter(Boolean))].map((k) => <option key={k} value={k}>{L(UNIT_L[k] || { en: k, hi: k, hinglish: k })}</option>)}
          </select>
        </div>
        {picks.length > 0 && (
          <div className="flex gap-1.5">
            {picks.map((n) => (
              <button key={n} type="button" aria-pressed={q === n} onClick={() => setF((s) => change(s, 'qty', show(n)))}
                className={cx('press num h-9 min-w-11 flex-1 rounded-full border-0 px-2 text-[0.9375rem] font-semibold', q === n ? 'bg-forest text-lime' : 'bg-white text-ink')}>{fmt(n)}</button>
            ))}
          </div>
        )}
      </div>

      {/* Rate: the price of one unit */}
      <div className={cx(row, 'border-t border-line-2')}>
        <label htmlFor={`lr-${line.id}`} className={cap}>{L({ en: 'Rate', hi: 'रेट', hinglish: 'Rate' })}</label>
        <span className={cx(box2, autoBox('rate'))}>
          <span className="font-bold text-sub">₹</span>
          <input id={`lr-${line.id}`} value={f.rate} onChange={(e) => setF((s) => change(s, 'rate', e.target.value))} onKeyDown={keys} onFocus={(e) => e.target.select()} inputMode="decimal" className={input} placeholder="—" />
          {autoTag('rate')}
          {u && <span className="shrink-0 text-[0.9375rem] font-medium text-sub">/ {ul}</span>}
        </span>
      </div>

      {/* Kul: the line's amount, the number that goes on the bill */}
      <div className={cx(row, 'border-t-2 border-ink/15')}>
        <label htmlFor={`la-${line.id}`} className="px-0.5 text-[0.875rem] font-bold text-ink">{L({ en: 'Amount', hi: 'कुल', hinglish: 'Kul' })}</label>
        <span className={cx(box2, autoBox('amount'))}>
          <span className="text-[1.125rem] font-bold text-sub">₹</span>
          <input id={`la-${line.id}`} autoFocus={!line.manual && !f.amount} value={f.amount} onChange={(e) => setF((s) => change(s, 'amount', e.target.value))} onKeyDown={keys} onFocus={(e) => e.target.select()} inputMode="decimal" className={cx(input, 'text-[1.375rem] font-extrabold')} placeholder="0" />
          {autoTag('amount')}
        </span>
        {/* the sum, spelled out: what a shopkeeper would say aloud to check it */}
        <p className="num m-0 px-0.5 text-[0.875rem] text-sub" aria-live="polite">
          {q > 0 && r > 0 && a > 0 ? `${show(q)} ${ul} × ₹${show(r)} = ₹${show(a)}` : a > 0 && !(q > 0) ? L({ en: 'No quantity: the amount is the price', hi: 'मात्रा नहीं: कुल ही दाम है', hinglish: 'Kitna nahi: kul hi daam hai' }) : L({ en: 'Fill any two, the third fills itself', hi: 'कोई दो भरिए, तीसरा अपने आप', hinglish: 'Koi do bhariye, teesra apne aap' })}
        </p>
      </div>

      <div className="flex items-center gap-2 pt-2">
        <button type="button" onClick={onRemove} aria-label={L({ en: 'Remove this item', hi: 'यह सामान हटाएँ', hinglish: 'Yeh samaan hatayein' })} className="press grid size-12 shrink-0 place-items-center rounded-full border-0 bg-err-tint text-[1.125rem] text-err"><Trash weight="bold" /></button>
        <span className="flex-1" />
        <button type="button" onClick={cancel} className="press h-12 rounded-full border-0 bg-white px-4 text-[0.9375rem] font-semibold whitespace-nowrap text-ink">{L({ en: 'Cancel', hi: 'रद्द', hinglish: 'Rehne do' })}</button>
        <button type="button" onClick={save} disabled={!ok} className="press flex h-12 items-center gap-1.5 rounded-full border-0 bg-forest px-5 text-[1rem] font-bold whitespace-nowrap text-lime disabled:opacity-40"><Check weight="bold" />{L({ en: 'Done', hi: 'ठीक है', hinglish: 'Theek hai' })}</button>
      </div>
    </div>
  );
}
