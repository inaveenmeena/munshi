import { useState } from 'react';
import { Plus, Minus, X, Check, Microphone } from '@phosphor-icons/react';
import { UNITS, UNIT_LIST } from '../lineMath.js';
import { api, rid } from '../lib.js';
import { cx, Card, Rows, TopBar, PrimaryButton } from '../ui.jsx';
import { name0 } from './shared.jsx';
import { useRates, stockView, qtyFmt, stockTone } from './stockRules.jsx';

/**
 * Every item with its count, like the bill on a sale: step or type the number that is on the
 * shelf now, add an item the list does not have, then save once. Voice works here too.
 */
export function StockEdit({ app }) {
  const { L, data } = app;
  const [qty, setQty] = useState({}); // id -> the number typed (kept as text while typing)
  const [adds, setAdds] = useState([]);
  const [busy, setBusy] = useState(false);
  const items = [...data.products].sort((a, b) => name0(a.name).localeCompare(name0(b.name)));
  const rates = useRates(app);
  const now = (p) => qtyFmt(p.quantity);
  const val = (p) => qty[p.id] ?? String(now(p));
  const step = (p) => (UNITS[p.unit]?.step ?? 1) * (p.quantity >= 50 ? 5 : 1);
  const bump = (p, d) => setQty((s) => ({ ...s, [p.id]: String(Math.max(0, +((Number(val(p)) || 0) + d).toFixed(2))) }));
  const ok = (v) => v !== '' && v != null && Number.isFinite(Number(v)) && Number(v) >= 0;
  const changed = items.filter((p) => ok(qty[p.id]) && Number(qty[p.id]) !== now(p));
  const fresh = adds.filter((a) => a.name.trim().length >= 2 && ok(a.qty));
  const n = changed.length + fresh.length;
  const setAdd = (k, f) => setAdds((s) => s.map((a) => (a.key === k ? { ...a, ...f } : a)));
  async function save() {
    if (!n || busy) return;
    setBusy(true);
    try {
      // a count is what is on the shelf now, so every change is a "set"
      for (const p of changed) await api('/api/stock', { method: 'POST', body: { request_id: rid(), product_id: p.id, kind: 'set', quantity: Number(qty[p.id]) } });
      for (const a of fresh) await api('/api/stock', { method: 'POST', body: { request_id: rid(), new_product_name: a.name.trim(), unit: a.unit, kind: 'set', quantity: Number(a.qty) } });
      await app.refresh();
      app.showToast(L({ en: `${n} ${n === 1 ? 'item' : 'items'} updated`, hi: `${n} सामान अपडेट हुए`, hinglish: `${n} samaan update hue` }));
      app.go('stock');
    } catch (e) { await app.refresh(); app.showToast(e.message, true); setBusy(false); }
  }
  const box = 'num h-10 w-[56px] rounded-full border-0 bg-transparent text-center text-row font-semibold outline-none focus-visible:bg-white focus-visible:outline-2 focus-visible:outline-forest';
  return (
    <div className="flex min-h-[calc(100dvh-24px)] animate-in flex-col">
      <TopBar title={L({ en: 'Update stock', hi: 'माल अपडेट करें', hinglish: 'Maal update karein' })} onBack={() => app.go('stock')} back={L({ en: 'Back', hi: 'वापस', hinglish: 'Wapas' })} />
      <p className="m-0 px-6 pt-3 text-body text-sub">{L({ en: 'Set what is on the shelf now, or say it', hi: 'शेल्फ़ पर अभी जितना है, वो लिखिए या बोलिए', hinglish: 'Shelf par abhi jitna hai, woh likhiye ya boliye' })}</p>
      <Card className="mt-3 px-4">
        <Rows>
          {items.map((p) => {
            const moved = changed.includes(p);
            return (
              <div key={p.id} className={cx('-mx-4 flex min-h-[64px] items-center gap-2 px-4 py-2.5 transition-colors', moved && 'bg-lime-soft')}>
                <button type="button" onClick={() => app.openSheet('product', p.id)} className="flex min-w-0 flex-1 flex-col border-0 bg-transparent p-0 text-left leading-tight">
                  <span className="truncate text-row font-semibold">{name0(p.name)}</span>
                  <span className={cx('text-meta', moved ? 'font-semibold text-lime-ink' : 'text-sub')}>
                    {moved ? L({ en: `was ${now(p)} ${p.unit}`, hi: `पहले ${now(p)} ${p.unit}`, hinglish: `pehle ${now(p)} ${p.unit}` })
                      : p.uncounted ? L({ en: 'Not counted', hi: 'गिना नहीं', hinglish: 'Gina nahi' })
                      : (() => { const v = stockView(p, rates); const tone = stockTone(v, L); return v.crit || v.warn ? <>{p.unit} · <b style={{ color: tone.ink }}>{tone.label}</b></> : p.unit; })()}
                  </span>
                </button>
                {/* one pill like the sale bill's stepper: white minus, the number, forest plus */}
                <div className="flex h-[46px] shrink-0 items-center gap-0.5 rounded-full bg-paper px-[3px]">
                  <button type="button" aria-label={L({ en: `Less ${name0(p.name)}`, hi: `${name0(p.name)} कम`, hinglish: `${name0(p.name)} kam` })} onClick={() => bump(p, -step(p))} className="press grid size-10 place-items-center rounded-full border-0 bg-white"><Minus weight="bold" /></button>
                  <input value={val(p)} onChange={(e) => setQty((s) => ({ ...s, [p.id]: e.target.value.replace(/[^\d.]/g, '') }))} onFocus={(e) => e.target.select()} inputMode="decimal"
                    aria-label={L({ en: `${name0(p.name)} on the shelf, ${p.unit}`, hi: `${name0(p.name)} शेल्फ़ पर, ${p.unit}`, hinglish: `${name0(p.name)} shelf par, ${p.unit}` })} className={box} />
                  <button type="button" aria-label={L({ en: `More ${name0(p.name)}`, hi: `${name0(p.name)} ज़्यादा`, hinglish: `${name0(p.name)} zyada` })} onClick={() => bump(p, step(p))} className="press grid size-10 place-items-center rounded-full border-0 bg-forest text-white"><Plus weight="bold" /></button>
                </div>
              </div>
            );
          })}
          {adds.map((a) => (
            <div key={a.key} className="flex flex-col gap-2 py-3">
              <input autoFocus value={a.name} onChange={(e) => setAdd(a.key, { name: e.target.value })} placeholder={L({ en: 'Item name', hi: 'सामान का नाम', hinglish: 'Samaan ka naam' })}
                aria-label={L({ en: 'Item name', hi: 'सामान का नाम', hinglish: 'Samaan ka naam' })} className="h-11 rounded-full border-0 bg-paper px-4 text-row outline-none focus-visible:outline-2 focus-visible:outline-forest" />
              <div className="flex items-center gap-2">
                <select value={a.unit} onChange={(e) => setAdd(a.key, { unit: e.target.value })} aria-label={L({ en: 'Unit', hi: 'इकाई', hinglish: 'Unit' })} className="h-10 flex-1 rounded-full border-0 bg-paper px-4 text-body font-semibold">
                  {UNIT_LIST.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
                <input value={a.qty} onChange={(e) => setAdd(a.key, { qty: e.target.value.replace(/[^\d.]/g, '') })} inputMode="decimal" placeholder="0" aria-label={L({ en: 'How many', hi: 'कितना', hinglish: 'Kitna' })} className={box} />
                <button type="button" aria-label={L({ en: 'Remove', hi: 'हटाएँ', hinglish: 'Hatayein' })} onClick={() => setAdds((s) => s.filter((x) => x.key !== a.key))} className="grid size-10 place-items-center rounded-full border-0 bg-paper text-sub"><X weight="bold" /></button>
              </div>
            </div>
          ))}
        </Rows>
        <button type="button" onClick={() => setAdds((s) => [...s, { key: rid(), name: '', unit: 'packet', qty: '' }])} className="flex h-[52px] w-full items-center gap-2 border-0 border-t border-line bg-transparent text-row font-semibold text-forest">
          <Plus weight="bold" />{L({ en: 'New item', hi: 'नया सामान', hinglish: 'Naya samaan' })}
        </button>
      </Card>
      {/* the same footer as the sale bill: save on the left, the mic in thumb reach on the right */}
      <div className="sticky bottom-[max(16px,env(safe-area-inset-bottom))] z-[5] mx-4 mt-auto flex gap-2.5 pt-6">
        <PrimaryButton className="h-[58px] flex-1" disabled={!n || busy} onClick={save}><Check weight="bold" />{n ? L({ en: `Save ${n}`, hi: `${n} सेव करें`, hinglish: `${n} save karein` }) : L({ en: 'Save', hi: 'सेव करें', hinglish: 'Save karein' })}</PrimaryButton>
        <button type="button" onClick={() => app.onStockMic()} aria-label={L({ en: 'Say the stock', hi: 'माल बोलिए', hinglish: 'Maal boliye' })} className="mic-ball press grid size-[60px] shrink-0 place-items-center rounded-full border-0 text-[1.375rem] text-forest"><Microphone weight="fill" /></button>
      </div>
    </div>
  );
}
