import { useState } from 'react';
import { Check } from '@phosphor-icons/react';
import { api } from '../lib.js';
import { Sheet, PrimaryButton } from '../ui.jsx';
import { Title, Label, inputCls, digitsOf, showPhone } from './controls.jsx';

export function NewCustomer({ app, close }) {
  const { t, L } = app;
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [phone, setPhone] = useState('');
  async function submit() {
    if (name.trim().length < 2) return;
    try { const c = await api('/api/customers', { method: 'POST', body: { name: name.trim(), note: note.trim() || null, phone: phone.trim() || null } }); close(); await app.refresh(); app.go('customer', { id: c.id }); } catch (e2) { app.showToast(e2.message, true); }
  }
  return (
    <Sheet onClose={close} label={t('addCustomer')}>
      <Title>{t('addCustomer')}</Title>
      <div className="flex flex-col gap-2"><Label htmlFor="nc-name">{L({ en: 'Name', hi: 'नाम', hinglish: 'Naam' })}</Label><input id="nc-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} className={inputCls} /></div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="nc-note">{L({ en: 'Note · optional', hi: 'पहचान · ज़रूरी नहीं', hinglish: 'Pehchaan · zaroori nahi' })}</Label>
        <input id="nc-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={L({ en: 'e.g. doodh wale', hi: 'जैसे "दूध वाले"', hinglish: 'Jaise "doodh wale"' })} className={inputCls} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="nc-phone">{L({ en: 'WhatsApp number · optional', hi: 'WhatsApp नंबर · ज़रूरी नहीं', hinglish: 'WhatsApp number · zaroori nahi' })}</Label>
        <input id="nc-phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="98765 43210" className={inputCls} />
      </div>
      <PrimaryButton disabled={name.trim().length < 2} onClick={submit}><Check weight="bold" />{t('save')}</PrimaryButton>
    </Sheet>
  );
}

/** Add a supplier, or edit a saved one's name and WhatsApp number. */
export function SupplierEditSheet({ app, payload, close }) {
  const { L } = app;
  const s = payload?.supplier;
  const [name, setName] = useState(s?.name || '');
  const [phone, setPhone] = useState(s ? showPhone(s.phone) : '');
  const [busy, setBusy] = useState(false);
  async function save() {
    if (busy || name.trim().length < 2 || (phone.trim() && digitsOf(phone).length < 10)) return;
    setBusy(true);
    try {
      const saved = await api(s ? `/api/suppliers/${s.id}/edit` : '/api/suppliers', { method: 'POST', body: { name: name.trim(), phone } });
      close(); payload?.onDone?.(saved);
      app.showToast(s ? L({ en: 'Saved', hi: 'सेव हुआ', hinglish: 'Save ho gaya' }) : L({ en: `${saved.name} added`, hi: `${saved.name} जुड़ गए`, hinglish: `${saved.name} jud gaye` }));
    } catch (e) { app.showToast(e.message, true); setBusy(false); }
  }
  const title = s ? L({ en: 'Edit supplier', hi: 'सप्लायर बदलें', hinglish: 'Supplier badlein' }) : L({ en: 'New supplier', hi: 'नया सप्लायर', hinglish: 'Naya supplier' });
  return (
    <Sheet onClose={close} label={title}>
      <Title>{title}</Title>
      <div className="flex flex-col gap-2">
        <Label htmlFor="se-name">{L({ en: 'Supplier name', hi: 'सप्लायर का नाम', hinglish: 'Supplier ka naam' })}</Label>
        <input id="se-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={L({ en: 'e.g. Sharma Traders', hi: 'जैसे शर्मा ट्रेडर्स', hinglish: 'Jaise Sharma Traders' })} className={inputCls} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="se-phone">{L({ en: 'WhatsApp number · optional', hi: 'WhatsApp नंबर · ज़रूरी नहीं', hinglish: 'WhatsApp number · zaroori nahi' })}</Label>
        <input id="se-phone" value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} inputMode="tel" autoComplete="tel" placeholder="98765 43210" className={inputCls} />
      </div>
      <PrimaryButton disabled={busy || name.trim().length < 2 || (phone.trim() && digitsOf(phone).length < 10)} onClick={save}><Check weight="bold" />{L({ en: 'Save', hi: 'सेव करें', hinglish: 'Save karein' })}</PrimaryButton>
    </Sheet>
  );
}

/** Edit a customer: name, a note to tell two of the same name apart, WhatsApp number. */
export function CustomerEditSheet({ app, payload: { customer: c, onDone }, close }) {
  const { L } = app;
  const [name, setName] = useState(c.name);
  const [note, setNote] = useState(c.note || '');
  const [phone, setPhone] = useState(c.phone ? showPhone(c.phone) : '');
  const [busy, setBusy] = useState(false);
  const phoneOk = !phone.trim() || digitsOf(phone).length >= 10;
  async function save() {
    if (busy || name.trim().length < 2 || !phoneOk) return;
    setBusy(true);
    try {
      const saved = await api(`/api/customers/${c.id}/edit`, { method: 'POST', body: { name: name.trim(), note, phone: phone.trim() || null } });
      close(); onDone?.(saved); await app.refresh();
      app.showToast(L({ en: 'Saved', hi: 'सेव हुआ', hinglish: 'Save ho gaya' }));
    } catch (e) { app.showToast(e.message, true); setBusy(false); }
  }
  const title = L({ en: 'Edit customer', hi: 'ग्राहक बदलें', hinglish: 'Grahak badlein' });
  return (
    <Sheet onClose={close} label={title}>
      <Title>{title}</Title>
      <div className="flex flex-col gap-2">
        <Label htmlFor="ce-name">{L({ en: 'Name', hi: 'नाम', hinglish: 'Naam' })}</Label>
        <input id="ce-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="ce-note">{L({ en: 'Note · optional', hi: 'पहचान · ज़रूरी नहीं', hinglish: 'Pehchaan · zaroori nahi' })}</Label>
        <input id="ce-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={L({ en: 'e.g. near the mosque', hi: 'जैसे मस्जिद के पास', hinglish: 'Jaise masjid ke paas' })} className={inputCls} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="ce-phone">{L({ en: 'WhatsApp number · optional', hi: 'WhatsApp नंबर · ज़रूरी नहीं', hinglish: 'WhatsApp number · zaroori nahi' })}</Label>
        <input id="ce-phone" value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} inputMode="tel" autoComplete="tel" placeholder="98765 43210" className={inputCls} />
      </div>
      <PrimaryButton disabled={busy || name.trim().length < 2 || !phoneOk} onClick={save}><Check weight="bold" />{L({ en: 'Save', hi: 'सेव करें', hinglish: 'Save karein' })}</PrimaryButton>
    </Sheet>
  );
}
