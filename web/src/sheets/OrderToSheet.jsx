import { useEffect, useState } from 'react';
import { WhatsappLogo, Plus } from '@phosphor-icons/react';
import { api, rid, istToday, store } from '../lib.js';
import { Sheet, PrimaryButton, Avatar } from '../ui.jsx';
import { Title, Label, inputCls, digitsOf, showPhone } from './controls.jsx';

/** Send the order list to a supplier on WhatsApp: pick a saved one, or add one with a number. */
export function OrderToSheet({ app, payload: { text, amount }, close }) {
  const { L } = app;
  const [list, setList] = useState(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/suppliers').then((s) => { setList(s); setAdding(!s.length); }).catch(() => { setList([]); setAdding(true); }); }, []);
  const send = (s) => {
    app.whatsapp(s.phone, text);
    store.set('orderedOn', istToday());
    // keep the list on the supplier's page; WhatsApp has already opened, so a failed save must not block it
    api(`/api/suppliers/${s.id}/entries`, { method: 'POST', body: { request_id: rid(), kind: 'order', text } }).catch(() => {});
    close();
    app.showToast(L({ en: `Order sent to ${s.name}`, hi: `${s.name} को ऑर्डर भेजा`, hinglish: `${s.name} ko order bheja` }));
    app.go('supplier', { id: s.id, ask: 'order', amount }); // then: how was it paid
  };
  async function addAndSend() {
    if (busy || name.trim().length < 2) return;
    setBusy(true);
    try { send(await api('/api/suppliers', { method: 'POST', body: { name: name.trim(), phone } })); } catch (e) { app.showToast(e.message, true); setBusy(false); }
  }
  const title = L({ en: 'Send order to', hi: 'ऑर्डर किसे भेजें', hinglish: 'Order kise bhejein' });
  return (
    <Sheet onClose={close} label={title}>
      <Title sub={L({ en: 'WhatsApp opens with the list ready to send', hi: 'WhatsApp में सूची तैयार खुलेगी', hinglish: 'WhatsApp mein list taiyaar khulegi' })}>{title}</Title>
      {list?.length > 0 && (
        <div className="flex flex-col">
          {list.map((s) => (
            <button key={s.id} type="button" onClick={() => send(s)} className="flex min-h-[58px] items-center gap-3 border-0 border-b border-line bg-transparent py-2.5 text-left last:border-b-0">
              <Avatar name={s.name} size={44} />
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-row font-semibold">{s.name}</span>
                <span className="num text-meta text-sub">{showPhone(s.phone)}</span>
              </span>
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-cash-tint text-[1.375rem] text-cash-ink"><WhatsappLogo weight="fill" /></span>
            </button>
          ))}
        </div>
      )}
      {adding ? (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor="sp-name">{L({ en: 'Supplier name', hi: 'सप्लायर का नाम', hinglish: 'Supplier ka naam' })}</Label>
            <input id="sp-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={L({ en: 'e.g. Sharma Traders', hi: 'जैसे शर्मा ट्रेडर्स', hinglish: 'Jaise Sharma Traders' })} className={inputCls} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="sp-phone">{L({ en: 'WhatsApp number · optional', hi: 'WhatsApp नंबर · ज़रूरी नहीं', hinglish: 'WhatsApp number · zaroori nahi' })}</Label>
            <input id="sp-phone" value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addAndSend()} inputMode="tel" autoComplete="tel" placeholder="98765 43210" className={inputCls} />
          </div>
          <PrimaryButton disabled={busy || name.trim().length < 2 || (phone.trim() && digitsOf(phone).length < 10)} onClick={addAndSend}><WhatsappLogo weight="fill" />{L({ en: 'Save and send', hi: 'सेव करके भेजें', hinglish: 'Save karke bhejein' })}</PrimaryButton>
        </>
      ) : list && (
        <button type="button" onClick={() => setAdding(true)} className="flex h-12 items-center justify-center gap-1.5 rounded-full border-0 bg-paper text-body font-semibold"><Plus weight="bold" />{L({ en: 'New supplier', hi: 'नया सप्लायर', hinglish: 'Naya supplier' })}</button>
      )}
    </Sheet>
  );
}
