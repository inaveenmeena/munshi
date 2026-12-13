import { useState } from 'react';
import { Trash, ShareNetwork, PencilSimple, SpeakerHigh, Microphone } from '@phosphor-icons/react';
import { CATEGORY } from '../i18n.js';
import { api, inr, inrR, rid, istToday, shortDate, timeOf, deviceName, itemsLine, billNo } from '../lib.js';
import { PM, KIND, kindOf, payOf, live, R, cx, Sheet, PrimaryButton } from '../ui.jsx';

export function TxnSheet({ app, payload: x, close }) {
  const { t, L } = app;
  const [busy, setBusy] = useState(false);
  const [pricing, setPricing] = useState(null); // the bill line being re-priced
  const [price, setPrice] = useState('');
  // the counter list keeps its row in step with what is changed here
  const changed = (tx) => x.onChanged?.(tx);
  const k = kindOf(x);
  const m = KIND[k];
  const canChange = live(x) && x.type !== 'reversal';
  const pay = payOf(x);
  const when = `${x.business_date === istToday() ? t('today') : shortDate(x.business_date, 'long')}${x.created_at ? `, ${timeOf(x.created_at)}` : ''}`;
  const lines = x.items || [];
  // Delete never erases: it adds a reversal, and Undo writes the same entry again.
  async function reverse() {
    // a closed day's totals change when one of its entries goes: say so first
    if ((app.data.snapshot?.closes || []).some((c) => c.business_date === x.business_date)
      && !(await app.confirm(L({ en: 'This day is already closed. Removing this entry changes its totals. Remove it?', hi: 'यह दिन बंद हो चुका है। हटाने से उस दिन का हिसाब बदलेगा। हटाएँ?', hinglish: 'Ye din band ho chuka hai. Hatane se us din ka hisaab badlega. Hatayein?' })))) return;
    setBusy(true);
    const undoReq = rid(); // one id for the Undo button, so a double tap saves the entry once
    try {
      await api(`/api/transactions/${x.id}/reverse`, { method: 'POST', body: { request_id: rid(), reason: 'Reversed from entries' } });
      changed({ ...x, reversed: true, reversed_by_id: true });
      close(); await app.refresh();
      app.showToastUndo(L({ en: `Entry removed · ${R(x.amount_paise)}`, hi: `एंट्री हटाई · ${R(x.amount_paise)}`, hinglish: `Entry hatai · ${R(x.amount_paise)}` }), async () => {
        try {
          await api('/api/transactions', { method: 'POST', confirmAdvance: app.confirmAdvance, body: {
            request_id: undoReq, type: x.type, amount: x.amount_paise / 100, customer_id: x.customer_id || undefined,
            product_id: x.product_id || undefined, quantity: x.quantity ?? undefined, unit: x.unit || undefined, rate: x.rate_paise != null ? x.rate_paise / 100 : undefined, category: x.category || undefined, payment_mode: x.payment_mode || undefined,
            business_date: x.business_date, source: 'manual', note: 'Re-entered after undo', supplier: x.supplier || undefined, due_date: x.due_date || undefined, device: deviceName(),
            items: x.items?.length ? x.items.map((i) => ({ product_id: i.product_id, name: i.name, quantity: i.quantity, unit: i.unit, rate: i.rate, amount: i.amount })) : undefined,
          } });
          app.showToast(t('restored')); await app.refresh();
        } catch (e) { app.showToast(e.message, true); }
      });
    } catch (e) { app.showToast(e.message, true); setBusy(false); }
  }
  // Wrong mode? Cash and UPI swap in place (a linked correction); udhaar needs a customer, so it opens the form.
  async function setMode(to) {
    if (!canChange || to === pay) return;
    if (to === 'udhaar' || pay === 'udhaar') { close(); app.openSheet('entry', { type: to === 'udhaar' ? 'credit_sale' : 'cash_sale', mode: to, amount: x.amount_paise / 100, customerId: x.customer_id || '', date: x.business_date, corrects: x.id }); return; }
    try {
      const res = await api(`/api/transactions/${x.id}/correct`, { method: 'POST', confirmAdvance: app.confirmAdvance, body: { request_id: rid(), reason: 'Payment mode', changes: { payment_mode: to } } });
      changed(res.transaction);
      close(); app.showToast(L({ en: `Changed to ${L(PM[to].l)}`, hi: `${L(PM[to].l)} में बदला`, hinglish: `${L(PM[to].l)} mein badla` })); await app.refresh();
    } catch (e) { app.showToast(e.message, true); }
  }
  // Wrong price heard? Fix one line; the bill total follows when every line has a price.
  async function setLinePrice(n) {
    const v = Number(price);
    if (!(v > 0)) return;
    const items = lines.map((i, k) => ({ product_id: i.product_id, name: i.name, quantity: i.quantity, unit: i.unit, rate: null, amount: k === n ? v : i.amount }));
    const all = items.every((i) => i.amount != null);
    const amount = items.length === 1 ? v : all ? Math.round(items.reduce((a, i) => a + i.amount, 0) * 100) / 100 : x.amount_paise / 100;
    setBusy(true);
    try {
      const res = await api(`/api/transactions/${x.id}/correct`, { method: 'POST', confirmAdvance: app.confirmAdvance, body: { request_id: rid(), reason: 'Item price', changes: { items, amount } } });
      changed(res.transaction);
      close(); app.showToast(L({ en: `Price changed · total ${R(res.transaction.amount_paise)}`, hi: `दाम बदला · कुल ${R(res.transaction.amount_paise)}`, hinglish: `Daam badla · total ${R(res.transaction.amount_paise)}` })); await app.refresh();
    } catch (e) { app.showToast(e.message, true); setBusy(false); }
  }
  const shareText = [app.shop || t('myShop'), `${t('bill')} ${billNo(x.bill_no)} · ${shortDate(x.business_date, 'long')}`,
    ...lines.map((i) => `${itemsLine([i], 1)}${i.amount != null ? ` — ${inrR(i.amount)}` : ''}`), `${L(m.l)}: ${inr(x.amount_paise)}`, x.customer_name].filter(Boolean).join('\n');
  const by = [x.device, x.source === 'voice' ? L({ en: 'by voice', hi: 'आवाज़ से', hinglish: 'awaaz se' }) : x.source === 'typed' ? L({ en: 'typed', hi: 'लिखकर', hinglish: 'likhkar' }) : null].filter(Boolean).join(' · ');
  return (
    <Sheet onClose={close} label={L(m.l)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col leading-snug">
          <span className="text-meta font-semibold text-sub">{when}{x.bill_no != null ? ` · ${billNo(x.bill_no)}` : ''}</span>
          <span className="text-meta text-sub">{[x.customer_name || x.supplier, by].filter(Boolean).join(' · ') || L(m.l)}</span>
        </div>
        <span className={cx('num shrink-0 text-[2.125rem] leading-none font-semibold tracking-[-.04em]', k === 'rev' && 'line-through')} style={{ color: m.amt }}>{R(x.amount_paise)}</span>
      </div>
      {lines.length > 0 && (
        <div className="rounded-[20px] bg-chip px-3.5 py-1 [&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line-2">
          {lines.map((i, n) => {
            const a = i.amount_paise ?? (i.amount != null ? Math.round(i.amount * 100) : null);
            const nm = (i.name || '').split(' (')[0];
            const row = <><span className="font-semibold">{nm}{i.quantity != null && <span className="font-medium text-sub"> · {+Number(i.quantity).toFixed(2)} {i.unit || ''}</span>}</span><span className="num flex items-center gap-1.5 font-semibold">{a != null ? inr(a) : <span className="text-sub">{L({ en: 'price?', hi: 'दाम?', hinglish: 'daam?' })}</span>}{canChange && <PencilSimple weight="bold" className="text-meta text-sub" />}</span></>;
            if (!canChange || !x.type?.endsWith('sale')) return <div key={n} className="flex justify-between py-2.5 text-body">{row}</div>;
            return (
              <div key={n} className="py-1">
                <button type="button" aria-expanded={pricing === n} onClick={() => { setPricing(pricing === n ? null : n); setPrice(a != null ? String(a / 100) : ''); }}
                  aria-label={L({ en: `Change price of ${nm}`, hi: `${nm} का दाम बदलें`, hinglish: `${nm} ka daam badlein` })}
                  className="flex w-full justify-between gap-3 border-0 bg-transparent px-0 py-1.5 text-left text-body text-ink">{row}</button>
                {pricing === n && (
                  <div className="flex gap-2 pt-1 pb-1.5">
                    <label className="flex h-12 min-w-0 flex-1 items-center gap-1 rounded-full bg-white px-4 focus-within:outline-3 focus-within:outline-cash">
                      <span className="font-semibold text-sub">₹</span>
                      <input autoFocus onFocus={(e) => e.target.select()} value={price} onChange={(e) => setPrice(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && setLinePrice(n)} inputMode="decimal"
                        aria-label={L({ en: `Price of ${nm}`, hi: `${nm} का दाम`, hinglish: `${nm} ka daam` })} className="num min-w-0 flex-1 border-0 bg-transparent text-row outline-none" />
                    </label>
                    <button type="button" disabled={busy} onClick={() => setLinePrice(n)} className="h-12 rounded-full border-0 bg-forest px-5 text-row font-semibold text-lime">{L({ en: 'Save', hi: 'सेव', hinglish: 'Save' })}</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {pay ? (
        <>
          <span className="text-meta font-semibold">{L({ en: 'Paid by', hi: 'भुगतान', hinglish: 'Payment' })}</span>
          <div className="grid grid-cols-3 gap-2">
            {['cash', 'upi', 'udhaar'].map((p) => {
              const pm = PM[p]; const on = pay === p;
              return (
                <button key={p} type="button" aria-pressed={on} onClick={() => setMode(p)} disabled={!canChange}
                  className="flex h-[52px] items-center justify-center gap-1.5 rounded-full border-0 text-body font-semibold" style={{ background: pm.tint, color: pm.fg, boxShadow: on ? `inset 0 0 0 2px ${pm.bg}` : 'none' }}>
                  <pm.Icon weight="duotone" />{L(pm.l)}
                </button>
              );
            })}
          </div>
          <span className="-mt-1.5 text-meta text-sub">{!canChange ? L(KIND.rev.l) : pay === 'udhaar' ? L({ en: `On ${x.customer_name}'s khata`, hi: `${x.customer_name} के खाते में`, hinglish: `${x.customer_name} ke khate mein` }) : L({ en: 'Wrong mode? Tap the right one.', hi: 'गलत? सही वाला दबाइए।', hinglish: 'Galat? Sahi wala dabaiye.' })}</span>
        </>
      ) : x.type === 'expense' ? <span className="text-body font-semibold">{L(CATEGORY[x.category] || CATEGORY.other)}</span> : null}
      {x.transcript && (
        <div className="flex items-start gap-2.5 rounded-[20px] bg-chip px-3.5 py-3">
          <Microphone weight="duotone" className="mt-0.5 shrink-0 text-forest" />
          <span className="flex-1 text-body italic">“{x.transcript}”</span>
          <button type="button" aria-label={t('hearIt')} onClick={() => app.speak({ en: x.transcript, hi: x.transcript, hinglish: x.transcript, ta: x.transcript }, { force: true })} className="grid size-9 place-items-center rounded-full border-0 bg-white"><SpeakerHigh weight="duotone" /></button>
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => app.share(shareText)} className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full border-0 bg-paper text-body font-semibold"><ShareNetwork weight="duotone" />{t('share')}</button>
        {canChange && <button type="button" onClick={() => { close(); app.openSheet('entry', { type: x.type, mode: x.payment_mode, amount: x.amount_paise / 100, customerId: x.customer_id || '', category: x.category, supplier: x.supplier, date: x.business_date, corrects: x.id }); }} className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full border-0 bg-paper text-body font-semibold"><PencilSimple weight="bold" />{t('edit')}</button>}
      </div>
      <div className={cx('grid gap-2.5', canChange ? 'grid-cols-[1fr_1.3fr]' : 'grid-cols-1')}>
        {canChange && <PrimaryButton tone="danger" className="h-[52px] text-row" disabled={busy} onClick={reverse}><Trash weight="duotone" />{L({ en: 'Delete', hi: 'हटाएँ', hinglish: 'Hatayein' })}</PrimaryButton>}
        <PrimaryButton className="h-[52px] text-row" onClick={close}>{t('done')}</PrimaryButton>
      </div>
      {canChange && <p className="m-0 text-center text-meta text-sub">{L({ en: 'Deleting keeps the original in the record and adds a reversal.', hi: 'हटाने पर मूल एंट्री रिकॉर्ड में रहती है।', hinglish: 'Hatane par original entry record mein rehti hai.' })}</p>}
    </Sheet>
  );
}
