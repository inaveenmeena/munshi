import { useState } from 'react';
import { Check, Plus } from '@phosphor-icons/react';
import { api, rid } from '../lib.js';
import { Sheet, PrimaryButton, Stepper } from '../ui.jsx';
import { UNITS } from '../lineMath.js';
import { Title } from './controls.jsx';

export function ProductSheet({ app, payload, close }) {
  // the Maal list sends its traffic-light status along, so the sheet says the same thing
  const id = payload?.id ?? payload;
  const { t, L, data } = app;
  const p = data.products.find((x) => x.id === id);
  const start = p ? (p.uncounted ? 0 : +Number(p.quantity).toFixed(2)) : 0;
  // one number: what is on the shelf now. More came in? Step it up. Some went bad? Step it down.
  const [q, setQ] = useState(start);
  const [low, setLow] = useState(p ? String(p.low_threshold) : '');
  const [req] = useState(rid);
  const [busy, setBusy] = useState(false);
  if (!p) return null;
  const step = (UNITS[p.unit]?.step ?? 1) * (p.quantity >= 50 ? 5 : 1);
  const lowChanged = low !== '' && Number(low) !== p.low_threshold;
  const changed = q !== start || p.uncounted;
  async function submit() {
    if (!(q >= 0) || busy || (!changed && !lowChanged)) return;
    setBusy(true);
    try {
      // only the warning level changed: add nothing, so the count stays as it is
      const r = await api('/api/stock', { method: 'POST', body: { request_id: req, product_id: p.id, kind: changed ? 'set' : 'add', quantity: changed ? Number(q) : 0, low_threshold: low === '' ? undefined : Number(low) } });
      close(); app.showToast(L({ en: `${p.name.split(' (')[0]} is now ${+Number(r.product.quantity).toFixed(2)} ${p.unit}`, hi: `${p.name.split(' (')[0]} अब ${+Number(r.product.quantity).toFixed(2)} ${p.unit}`, hinglish: `${p.name.split(' (')[0]} ab ${+Number(r.product.quantity).toFixed(2)} ${p.unit}` })); await app.refresh();
    } catch (e2) { app.showToast(e2.message, true); setBusy(false); }
  }
  return (
    <Sheet onClose={close} label={p.name}>
      <Title sub={p.uncounted ? L({ en: 'Not counted yet', hi: 'अभी गिना नहीं', hinglish: 'Abhi gina nahi' }) : payload?.tone ? <b style={{ color: payload.tone.ink }}>{payload.tone.label}</b> : p.is_low ? L({ en: 'Running low', hi: 'कम है', hinglish: 'Kam hai' }) : null}>{p.name.split(' (')[0]}</Title>
      <div className="flex items-center justify-between gap-3">
        <span className="flex flex-col leading-tight">
          <span className="text-body font-semibold">{L({ en: 'On the shelf now', hi: 'अभी शेल्फ़ पर', hinglish: 'Abhi shelf par' })}</span>
          {q !== start && !p.uncounted && <span className="text-meta font-semibold text-lime-ink">{L({ en: `was ${start}`, hi: `पहले ${start}`, hinglish: `pehle ${start}` })}</span>}
        </span>
        <Stepper value={`${q} ${p.unit}`} minW={84} onDec={() => setQ((v) => Math.max(0, +(v - step).toFixed(2)))} onInc={() => setQ((v) => +(v + step).toFixed(2))} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="ps-low" className="text-body font-semibold">{L({ en: 'Warn me when below', hi: 'इससे कम हो तो बताएँ', hinglish: 'Isse kam ho to batayein' })}</label>
        <input id="ps-low" value={low} onChange={(e) => setLow(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className="num h-12 w-28 rounded-full border-0 bg-paper px-4 text-right text-row font-semibold outline-none focus-visible:outline-3 focus-visible:outline-cash" />
      </div>
      <PrimaryButton disabled={busy || (!changed && !lowChanged)} onClick={submit}><Check weight="bold" />{t('save')}</PrimaryButton>
      <button type="button" onClick={() => { close(); app.go('order', { add: p.id }); }} className="flex h-12 items-center justify-center gap-1.5 rounded-full border-0 bg-paper text-body font-semibold"><Plus weight="bold" />{L({ en: 'Add to an order', hi: 'ऑर्डर में जोड़ें', hinglish: 'Order mein jodein' })}</button>
    </Sheet>
  );
}
