import { useState } from 'react';
import { Check } from '@phosphor-icons/react';
import { CATEGORY } from '../i18n.js';
import { rid, istToday, deviceName } from '../lib.js';
import { PM, KIND, kindOf, Sheet, PrimaryButton, Segmented } from '../ui.jsx';
import { Title, Label, inputCls, Chips } from './controls.jsx';
import { useAdvanceCheck } from './entryReview.jsx';

const FORM_TYPES = ['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase'];

export function EntryForm({ app, payload = {}, close }) {
  const [checkAdvance, prompt] = useAdvanceCheck(app);
  const { t, L, data } = app;
  const [type, setType] = useState(payload.type || 'cash_sale');
  const [mode, setMode] = useState(payload.mode === 'upi' ? 'upi' : 'cash');
  const [req] = useState(rid);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [amount, setAmount] = useState(payload.amount ? String(payload.amount) : '');
  const [cust, setCust] = useState(payload.customerId || (payload.newName ? '__new' : ''));
  const [newName, setNewName] = useState(payload.newName || '');
  const [category, setCategory] = useState(payload.category || 'other');
  const [supplier, setSupplier] = useState(payload.supplier || '');
  const [date, setDate] = useState(payload.date || istToday());
  const needsCustomer = type === 'credit_sale' || type === 'collection';
  const valid = Number(amount) > 0 && (!needsCustomer || (cust && cust !== '__new') || (cust === '__new' && newName.trim()));
  async function submit() {
    if (!valid || busy) return;
    const body = { request_id: req, type, amount: Number(amount), business_date: date, source: 'manual', device: deviceName(), language: app.lang };
    if (type === 'cash_sale' || type === 'stock_purchase' || type === 'expense') body.payment_mode = mode;
    if (cust && cust !== '__new') body.customer_id = cust;
    else if (cust === '__new' && newName.trim()) body.new_customer_name = newName.trim();
    if (type === 'expense') body.category = category;
    if (type === 'stock_purchase' && supplier.trim()) body.supplier = supplier.trim();
    setBusy(true); setErr('');
    try {
      // Editing a saved entry is a correction: the original is reversed and kept, the new one is linked to it.
      // The amount goes in only if it was changed: sending it clears the bill's per-item prices.
      const changes = { type, business_date: body.business_date, category: body.category, payment_mode: body.payment_mode, supplier: body.supplier, customer_id: body.customer_id, new_customer_name: body.new_customer_name };
      if (Number(amount) !== Number(payload.amount)) changes.amount = body.amount;
      if (!payload.corrects && !(await checkAdvance(body))) { setBusy(false); return; }
      const res = payload.corrects
        ? await app.post(`/api/transactions/${payload.corrects}/correct`, { request_id: req, reason: 'Edited', changes })
        : await app.post('/api/transactions', body);
      if (payload.replaces) { payload.replaces.state = 'cancelled'; app.bump(); }
      close();
      if (!res) return; // offline: kept on this phone, sent later
      app.ctx.saved.push(Object.assign(res.transaction, { customer_name: res.customer?.name }));
      app.announce(res);
      await app.refresh();
    } catch (e2) { setErr(e2.message); setBusy(false); }
  }
  if (prompt) return prompt;
  const title = payload.corrects ? t('edit') : type === 'stock_purchase' ? L({ en: 'Stock purchase', hi: 'माल ख़रीद', hinglish: 'Maal kharid' }) : L({ en: 'Add entry', hi: 'एंट्री लिखें', hinglish: 'Entry likhein' });
  return (
    <Sheet onClose={close} label={title}>
      <Title sub={payload.corrects ? L({ en: 'The original stays in the record', hi: 'मूल एंट्री रिकॉर्ड में रहेगी', hinglish: 'Original entry record mein rahegi' }) : null}>{title}</Title>
      <Chips value={type} onChange={setType} label={L({ en: 'What happened', hi: 'क्या हुआ', hinglish: 'Kya hua' })} options={FORM_TYPES.map((ty) => [ty, ty === 'cash_sale' ? L({ en: 'Sale', hi: 'बिक्री', hinglish: 'Sale' }) : ty === 'credit_sale' ? L(PM.udhaar.l) : L(KIND[kindOf({ type: ty })].l)])} />
      <label className="flex items-baseline gap-1 border-b-2 border-forest pb-1.5 focus-within:border-cash">
        <span className="text-[1.75rem] font-semibold text-sub">₹</span>
        <input autoFocus value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" aria-label={t('amount')} placeholder="0" onKeyDown={(e) => e.key === 'Enter' && submit()}
          className="num min-w-0 flex-1 border-0 bg-transparent text-[2.75rem] font-semibold tracking-[-.04em] outline-none" />
      </label>
      {(type === 'cash_sale' || type === 'stock_purchase' || type === 'expense') && (
        <div className="flex flex-col gap-2"><Label>{L({ en: 'Paid by', hi: 'भुगतान', hinglish: 'Payment' })}</Label>
          <Segmented className="mx-0" value={mode} onChange={setMode} label={L({ en: 'Paid by', hi: 'भुगतान', hinglish: 'Payment' })} options={[['cash', L(PM.cash.l)], ['upi', 'UPI']]} /></div>
      )}
      {(needsCustomer || type === 'cash_sale') && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="ef-cust">{t('customer')}{type === 'cash_sale' ? ` · ${L({ en: 'optional', hi: 'ज़रूरी नहीं', hinglish: 'zaroori nahi' })}` : ''}</Label>
          <select id="ef-cust" value={cust} onChange={(e) => setCust(e.target.value)} className={inputCls}>
            <option value="">—</option>
            {data.customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.note ? ` · ${c.note}` : ''}</option>)}
            <option value="__new">+ {t('addCustomer')}</option>
          </select>
          {cust === '__new' && <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t('newName')} aria-label={t('newName')} className={inputCls} />}
        </div>
      )}
      {type === 'expense' && <div className="flex flex-col gap-2"><Label>{t('category')}</Label><Chips value={category} onChange={setCategory} label={t('category')} options={Object.keys(CATEGORY).filter((k) => k !== 'stock').map((k) => [k, L(CATEGORY[k])])} /></div>}
      {type === 'stock_purchase' && <div className="flex flex-col gap-2"><Label htmlFor="ef-sup">{t('supplier')}</Label><input id="ef-sup" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Sharma Traders" className={inputCls} /></div>}
      <div className="flex flex-col gap-2"><Label htmlFor="ef-date">{t('date')}</Label><input id="ef-date" type="date" max={istToday()} value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></div>
      {err && <p role="alert" className="m-0 rounded-[18px] bg-err-tint px-4 py-3 text-meta font-semibold text-err">{err}</p>}
      <PrimaryButton disabled={!valid || busy} onClick={submit}><Check weight="bold" />{t('save')}</PrimaryButton>
    </Sheet>
  );
}
