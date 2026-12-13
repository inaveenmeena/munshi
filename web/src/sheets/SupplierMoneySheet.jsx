import { useState } from 'react';
import { api, inr, rid, deviceName } from '../lib.js';
import { cx, Sheet } from '../ui.jsx';
import { PayButton } from '../talk/Payment.jsx';
import { Title } from './controls.jsx';

/**
 * Money with a supplier. "buy": stock came in; pick how it was paid, the same three
 * buttons as a sale (Cash / UPI paid now, Udhaar = owe them). "paid": settle what is owed.
 */
export function SupplierMoneySheet({ app, payload: { supplier: s, kind, onDone, afterOrder, amount }, close }) {
  const { L } = app;
  // order total from the rates typed on the order, or what is owed when paying
  const [amt, setAmt] = useState(amount > 0 ? String(amount / 100) : kind === 'paid' && s.owed_paise > 0 ? String(s.owed_paise / 100) : '');
  const [busy, setBusy] = useState(false);
  const [req] = useState(rid);
  const n = Number(amt);
  const ok = Number.isFinite(n) && n > 0;
  async function save(mode) {
    if (!ok || busy) return;
    setBusy(true);
    try {
      if (kind === 'buy' && mode !== 'udhaar') {
        // paid on the spot: an ordinary stock purchase under their name
        await api('/api/transactions', { method: 'POST', body: { request_id: req, type: 'stock_purchase', amount: n, payment_mode: mode, supplier: s.name, source: 'manual', device: deviceName(), language: app.lang } });
      } else {
        await api(`/api/suppliers/${s.id}/entries`, { method: 'POST', body: { request_id: req, kind: kind === 'buy' ? 'bill' : 'paid', amount: n, payment_mode: mode } });
      }
      close();
      onDone?.(await api('/api/suppliers/' + s.id));
      if (mode !== 'udhaar') await app.refresh(); // cash left the shop, so today's numbers move
      const v = inr(n * 100);
      app.showToast(mode === 'udhaar' ? L({ en: `${v} added to what you owe ${s.name}`, hi: `${s.name} को ${v} और देना है`, hinglish: `${s.name} ko ${v} aur dena hai` })
        : kind === 'paid' ? L({ en: `Paid ${v} to ${s.name}`, hi: `${s.name} को ${v} दिए`, hinglish: `${s.name} ko ${v} diye` })
        : L({ en: `Stock of ${v} noted`, hi: `${v} का माल लिखा`, hinglish: `${v} ka maal likha` }));
    } catch (e) { app.showToast(e.message, true); setBusy(false); }
  }
  const title = kind === 'paid' ? L({ en: `Pay ${s.name}`, hi: `${s.name} को चुकाएँ`, hinglish: `${s.name} ko chukayein` })
    : afterOrder ? L({ en: 'Bill for this order', hi: 'इस ऑर्डर का बिल', hinglish: 'Is order ka bill' })
    : L({ en: `Stock from ${s.name}`, hi: `${s.name} से माल आया`, hinglish: `${s.name} se maal aaya` });
  return (
    <Sheet onClose={close} label={title}>
      <Title sub={kind === 'paid' && s.owed_paise > 0 ? L({ en: `You owe ${inr(s.owed_paise)}`, hi: `${inr(s.owed_paise)} देना है`, hinglish: `${inr(s.owed_paise)} dena hai` })
        : afterOrder ? L({ en: `Udhaar adds to what you owe ${s.name}`, hi: `उधार चुनें तो ${s.name} के "देना है" में जुड़ेगा`, hinglish: `Udhaar chunein to ${s.name} ke "Dena hai" mein judega` }) : null}>{title}</Title>
      <label className="flex h-[64px] items-center gap-2 rounded-full bg-paper px-5 focus-within:outline-3 focus-within:outline-cash">
        <span className="text-title font-semibold text-sub">₹</span>
        <input autoFocus value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" placeholder="0"
          aria-label={L({ en: 'Amount', hi: 'रकम', hinglish: 'Amount' })} className="num min-w-0 flex-1 border-0 bg-transparent text-[1.75rem] font-semibold outline-none" />
      </label>
      <span className="text-meta font-semibold">{L({ en: 'How did you pay?', hi: 'पैसे कैसे दिए?', hinglish: 'Paise kaise diye?' })}</span>
      <div className={cx('grid gap-2 transition-opacity', kind === 'buy' ? 'grid-cols-3' : 'grid-cols-2', (!ok || busy) && 'pointer-events-none opacity-40')}>
        <PayButton k="cash" app={app} onClick={() => save('cash')} />
        <PayButton k="upi" app={app} onClick={() => save('upi')} />
        {kind === 'buy' && <PayButton k="udhaar" app={app} onClick={() => save('udhaar')} />}
      </div>
      {afterOrder && <button type="button" onClick={close} className="press h-11 rounded-full border-0 bg-transparent text-body font-semibold text-sub">{L({ en: 'Later, when the stock comes', hi: 'बाद में, माल आने पर', hinglish: 'Baad mein, maal aane par' })}</button>}
    </Sheet>
  );
}
