import { useState } from 'react';
import { Check, ShareNetwork, WhatsappLogo, Copy, Info } from '@phosphor-icons/react';
import { api, istToday, store } from '../lib.js';
import { Sheet, PrimaryButton } from '../ui.jsx';
import { Title, inputCls, digitsOf } from './controls.jsx';

/** A reminder to a customer with no number yet: save their WhatsApp number once, then send. */
export function WaNumberSheet({ app, payload: { customer, text }, close }) {
  const { L } = app;
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      const c = await api(`/api/customers/${customer.id}/phone`, { method: 'POST', body: { phone } });
      app.whatsapp(c.phone, text);
      store.set(`reminded.${customer.id}`, istToday());
      close();
      app.refresh();
    } catch (e) { app.showToast(e.message, true); setBusy(false); }
  }
  return (
    <Sheet onClose={close} label={customer.name}>
      <Title sub={L({ en: 'Save it once and reminders go straight to them', hi: 'एक बार सेव करें, फिर याद-दिहानी सीधे जाएगी', hinglish: 'Ek baar save karein, phir reminder seedha jayega' })}>
        {L({ en: `${customer.name}'s WhatsApp number`, hi: `${customer.name} का WhatsApp नंबर`, hinglish: `${customer.name} ka WhatsApp number` })}
      </Title>
      <input autoFocus value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} inputMode="tel" autoComplete="tel" placeholder="98765 43210"
        aria-label={L({ en: 'WhatsApp number', hi: 'WhatsApp नंबर', hinglish: 'WhatsApp number' })} className={inputCls} />
      <PrimaryButton disabled={busy || digitsOf(phone).length < 10} onClick={save}><WhatsappLogo weight="fill" />{L({ en: 'Save and send', hi: 'सेव करके भेजें', hinglish: 'Save karke bhejein' })}</PrimaryButton>
      <button type="button" onClick={() => { app.share(text); store.set(`reminded.${customer.id}`, istToday()); close(); }} className="flex h-12 items-center justify-center gap-1.5 rounded-full border-0 bg-paper text-body font-semibold">
        <ShareNetwork weight="duotone" />{L({ en: 'Send without a number', hi: 'बिना नंबर के भेजें', hinglish: 'Bina number ke bhejein' })}
      </button>
    </Sheet>
  );
}

/** One book, many phones: the server is the book, so another phone just opens the same address. */
export function OtherPhoneSheet({ app, close }) {
  const { t, L } = app;
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const urls = local ? (app.config?.lan_urls || []) : [location.origin];
  const url = urls[0];
  const secure = location.protocol === 'https:';
  async function copy() { try { await navigator.clipboard.writeText(url); app.showToast(t('copied')); } catch { app.showToast(url); } }
  const point = (text) => <li className="flex gap-2 text-body"><Check weight="bold" className="mt-1 shrink-0 text-cash-ink" />{text}</li>;
  return (
    <Sheet onClose={close} label={t('otherPhone')}>
      <Title sub={t('otherPhoneS')}>{t('otherPhone')}</Title>
      {url ? (
        <div className="flex flex-col gap-1 rounded-[20px] bg-chip px-4 py-3.5">
          <span className="text-meta text-sub">{local ? t('otherPhoneHow') : L({ en: 'Open this link:', hi: 'यह लिंक खोलिए:', hinglish: 'Yeh link kholiye:' })}</span>
          <span translate="no" className="text-title font-semibold break-all select-all">{url.replace(/^https?:\/\//, '')}</span>
        </div>
      ) : <p className="m-0 flex gap-2 rounded-[20px] bg-chip px-4 py-3.5 text-body"><Info weight="duotone" className="mt-0.5 shrink-0" />{L({ en: 'Could not find this computer’s Wi‑Fi address. On the other phone, open this computer’s IP address with :3000.', hi: 'इस कंप्यूटर का Wi‑Fi पता नहीं मिला। दूसरे फ़ोन पर इस कंप्यूटर का IP और :3000 खोलिए।', hinglish: 'Is computer ka Wi‑Fi pata nahi mila. Doosre phone par IP aur :3000 kholiye.' })}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {point(L({ en: 'Entries from every phone go straight into the same book.', hi: 'हर फ़ोन की एंट्री तुरंत एक ही बही में जुड़ती है।', hinglish: 'Har phone ki entry turant ek hi bahi mein judti hai.' }))}
        {point(L({ en: 'Offline entries wait on the phone and sync when it reconnects.', hi: 'नेट न हो तो फ़ोन पर रुकती है, बाद में अपने-आप जुड़ जाती है।', hinglish: 'Net na ho to phone par rukti hai, baad mein jud jaati hai.' }))}
        {!secure && point(L({ en: 'Phones block the mic on a plain Wi‑Fi link, so use Touch there. Voice needs an https link.', hi: 'Wi‑Fi लिंक पर फ़ोन माइक नहीं देता: वहाँ टच से एंट्री करें।', hinglish: 'Wi‑Fi link par phone mic nahi deta: wahan Touch se entry karein.' }))}
      </ul>
      {url && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={copy} className="flex h-[52px] items-center justify-center gap-1.5 rounded-full border-0 bg-paper text-row font-semibold"><Copy weight="duotone" />{L({ en: 'Copy', hi: 'कॉपी', hinglish: 'Copy' })}</button>
          <PrimaryButton className="h-[52px] text-row" onClick={() => app.share(`${app.shop || 'Munshi'} — ${url}`)}><ShareNetwork weight="duotone" />{t('sendLink')}</PrimaryButton>
        </div>
      )}
    </Sheet>
  );
}
