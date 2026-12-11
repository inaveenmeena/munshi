// Bottom sheets: entry detail, edit, touch entry with keypad, stock item, new customer, other phone, sample sentences.
import { useEffect, useState } from 'react';
import { Check, Trash, ShareNetwork, PencilSimple, SpeakerHigh, Backspace, MagnifyingGlass, UserPlus, Copy, Info, Microphone, CaretRight, CaretLeft } from '@phosphor-icons/react';
import { TYPE, CATEGORY, tr } from './i18n.js';
import { api, inr, inrR, rid, istToday, shortDate, timeOf, deviceName, itemsLine, billNo, store } from './lib.js';
import { PM, KIND, kindOf, payOf, live, R, cx, Sheet, PrimaryButton, Segmented, Stepper, Avatar } from './ui.jsx';
import { PayButton } from './Talk.jsx';

export function Sheets({ app, sheet }) {
  const close = app.closeSheet;
  const map = { entry: EntryForm, touch: TouchSheet, txn: TxnSheet, product: ProductSheet, newCustomer: NewCustomer, otherPhone: OtherPhoneSheet, demo: DemoSheet };
  const C = map[sheet.kind];
  return C ? <C app={app} payload={sheet.payload} close={close} /> : null;
}

const Title = ({ children, sub }) => (
  <div className="flex flex-col gap-0.5">
    <h2 className="m-0 text-[1.25rem] font-extrabold tracking-[-.02em]">{children}</h2>
    {sub && <span className="text-[0.875rem] text-sub">{sub}</span>}
  </div>
);
const Label = ({ children, htmlFor }) => <label htmlFor={htmlFor} className="text-[0.875rem] font-semibold">{children}</label>;
const inputCls = 'h-[52px] w-full rounded-full border-0 bg-paper px-[18px] text-[1rem] outline-none focus-visible:outline-3 focus-visible:outline-cash';
function Chips({ value, onChange, options, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={cx('h-11 rounded-full border-0 px-4 text-[0.9375rem] font-semibold transition-colors', value === v ? 'bg-ink text-white' : 'bg-paper text-ink')}>{l}</button>
      ))}
    </div>
  );
}
/** The big amount readout with the underline from the design. */
function AmountLine({ value, label }) {
  return (
    <div className="flex items-baseline gap-1 border-b-2 border-forest pb-1.5" aria-label={label} aria-live="polite">
      <span className="text-[1.75rem] font-bold text-sub">₹</span>
      <span className="num text-[2.75rem] font-extrabold tracking-[-.04em]">{Number(value || 0).toLocaleString('en-IN')}</span>
    </div>
  );
}
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'del'];
/** Big number pad: easier than the phone keyboard for older hands. */
function Keypad({ value, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-3 gap-2">
      {KEYS.map((k) => (
        <button key={k} type="button" aria-label={k === 'del' ? 'Delete' : k} onClick={() => onChange(k === 'del' ? value.slice(0, -1) : value.length < 7 ? (value + k).replace(/^0+/, '') : value)}
          className="press grid h-14 place-items-center rounded-[18px] border-0 bg-paper text-[1.5rem] font-bold">
          {k === 'del' ? <Backspace weight="bold" /> : k}
        </button>
      ))}
    </div>
  );
}
function CustomerList({ app, value, onPick, limit = 6 }) {
  const { L, data } = app;
  const [q, setQ] = useState('');
  const ql = q.trim().toLowerCase();
  const list = [...data.customers].sort((a, b) => b.balance_paise - a.balance_paise).filter((c) => !ql || c.name.toLowerCase().includes(ql) || (c.note || '').toLowerCase().includes(ql)).slice(0, limit);
  const exact = data.customers.some((c) => c.name.toLowerCase() === ql);
  return (
    <div className="flex flex-col gap-2">
      <label className="flex h-[50px] items-center gap-2.5 rounded-full bg-paper px-[18px] text-sub focus-within:outline-3 focus-within:outline-cash">
        <MagnifyingGlass weight="bold" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L({ en: 'Say or type a name', hi: 'नाम लिखें', hinglish: 'Naam likhein' })} aria-label={L({ en: 'Customer name', hi: 'ग्राहक का नाम', hinglish: 'Grahak ka naam' })} className="min-w-0 flex-1 border-0 bg-transparent text-[1rem] text-ink outline-none" />
      </label>
      <div className="[&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line">
        {list.map((c) => (
          <button key={c.id} type="button" aria-pressed={value === c.id} onClick={() => onPick(c)} className={cx('flex w-full items-center gap-3 border-0 bg-transparent py-2.5 text-left', value === c.id && 'rounded-[16px] bg-lime-soft px-2')}>
            <Avatar name={c.name} size={40} />
            <span className="flex min-w-0 flex-1 flex-col leading-tight"><span className="truncate text-[1rem] font-semibold">{c.name}{c.note ? ` · ${c.note}` : ''}</span><span className="text-[0.875rem] text-sub">{L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' })} {inr(c.balance_paise)}</span></span>
            {value === c.id ? <Check weight="bold" className="text-cash-ink" /> : <CaretRight weight="bold" className="text-faint" />}
          </button>
        ))}
        {ql.length > 1 && !exact && (
          <button type="button" onClick={() => onPick({ name: q.trim() })} className="flex w-full items-center gap-3 border-0 bg-transparent py-3 text-left text-[1rem] font-semibold">
            <span className="grid size-10 place-items-center rounded-full bg-paper text-[1.125rem]"><UserPlus weight="duotone" /></span>{L({ en: 'New customer', hi: 'नया ग्राहक', hinglish: 'Naya grahak' })}: {q.trim()}
          </button>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ touch entry
/** Touch mode: the amount on a keypad, then one tap on how it was paid. Saves with Undo, no confirm. */
function TouchSheet({ app, payload = {}, close }) {
  const { t, L, data } = app;
  const start = payload.type === 'credit_sale' ? 'sale' : payload.type === 'collection' ? 'collection' : payload.type === 'expense' ? 'expense' : payload.type === 'stock_purchase' ? 'stock_purchase' : 'sale';
  const [kind, setKind] = useState(start);
  const [amt, setAmt] = useState('');
  const [step, setStep] = useState('amount');
  const [cust, setCust] = useState(payload.customerId ? data.customers.find((c) => c.id === payload.customerId) || null : null);
  const [cat, setCat] = useState('other');
  const [req] = useState(rid);
  const [busy, setBusy] = useState(false);
  const ok = Number(amt) > 0;
  async function submit(type, mode, who = cust) {
    if (!ok || busy) return;
    if ((type === 'credit_sale' || type === 'collection') && !who) { setStep('customer'); return; }
    setBusy(true);
    const body = { request_id: req, type, amount: Number(amt), payment_mode: mode, business_date: istToday(), source: 'manual', device: deviceName(), language: app.lang };
    if (who?.id) body.customer_id = who.id; else if (who?.name) body.new_customer_name = who.name;
    if (type === 'expense') body.category = cat;
    try {
      const res = await app.post('/api/transactions', body);
      close();
      if (res) { app.announce(res); await app.refresh(); }
    } catch (e) { app.showToast(e.message, true); setBusy(false); }
  }
  const kinds = [['sale', L({ en: 'Sale', hi: 'बिक्री', hinglish: 'Sale' })], ['collection', L(KIND.got.l)], ['expense', L(KIND.exp.l)], ['stock_purchase', L(KIND.stock.l)]];
  if (step === 'customer') {
    const type = kind === 'collection' ? 'collection' : 'credit_sale';
    return (
      <Sheet onClose={close} label={L({ en: 'Whose khata?', hi: 'किसका खाता?', hinglish: 'Kiska khata?' })}>
        <div className="flex items-center gap-2">
          <button type="button" aria-label={t('close')} onClick={() => setStep('amount')} className="grid size-11 place-items-center rounded-full border-0 bg-paper text-[1.125rem]"><CaretLeft weight="bold" /></button>
          <Title sub={`${type === 'collection' ? L(KIND.got.l) : L(PM.udhaar.l)} · ${inrR(Number(amt))}`}>{L({ en: 'Whose khata?', hi: 'किसका खाता?', hinglish: 'Kiska khata?' })}</Title>
        </div>
        <CustomerList app={app} value={cust?.id} onPick={(c) => { setCust(c); submit(type, type === 'collection' ? 'cash' : 'credit', c); }} />
      </Sheet>
    );
  }
  return (
    <Sheet onClose={close} label={L({ en: 'New entry', hi: 'नई एंट्री', hinglish: 'Nayi entry' })}>
      <Chips value={kind} onChange={setKind} options={kinds} label={L({ en: 'What happened', hi: 'क्या हुआ', hinglish: 'Kya hua' })} />
      {cust && <span className="flex items-center gap-2 text-[0.9375rem] font-semibold"><Avatar name={cust.name} size={28} />{cust.name}</span>}
      <AmountLine value={amt} label={t('amount')} />
      <Keypad value={amt} onChange={setAmt} label={t('amount')} />
      {kind === 'sale' ? (
        <>
          <span className="text-[0.875rem] font-semibold">{L({ en: 'How did they pay?', hi: 'पैसे कैसे दिए?', hinglish: 'Paise kaise diye?' })}</span>
          <div className={cx('grid grid-cols-3 gap-2 transition-opacity', !ok && 'opacity-40')}>
            <PayButton k="cash" app={app} onClick={() => submit('cash_sale', 'cash')} />
            <PayButton k="upi" app={app} onClick={() => submit('cash_sale', 'upi')} />
            <PayButton k="udhaar" app={app} onClick={() => submit('credit_sale', 'credit')} />
          </div>
        </>
      ) : (
        <>
          {kind === 'expense' && <Chips value={cat} onChange={setCat} label={t('category')} options={Object.keys(CATEGORY).filter((k) => k !== 'stock').map((k) => [k, L(CATEGORY[k])])} />}
          <PrimaryButton disabled={!ok || busy} onClick={() => submit(kind, 'cash')}><Check weight="bold" />{t('save')}{ok ? ` ${inrR(Number(amt))}` : ''}</PrimaryButton>
        </>
      )}
    </Sheet>
  );
}

// ------------------------------------------------------------------ edit / add form
const FORM_TYPES = ['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase'];
function EntryForm({ app, payload = {}, close }) {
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
  const title = payload.corrects ? t('edit') : type === 'stock_purchase' ? L({ en: 'Stock purchase', hi: 'माल ख़रीद', hinglish: 'Maal kharid' }) : L({ en: 'Add entry', hi: 'एंट्री लिखें', hinglish: 'Entry likhein' });
  return (
    <Sheet onClose={close} label={title}>
      <Title sub={payload.corrects ? L({ en: 'The original stays in the record', hi: 'मूल एंट्री रिकॉर्ड में रहेगी', hinglish: 'Original entry record mein rahegi' }) : null}>{title}</Title>
      <Chips value={type} onChange={setType} label={L({ en: 'What happened', hi: 'क्या हुआ', hinglish: 'Kya hua' })} options={FORM_TYPES.map((ty) => [ty, ty === 'cash_sale' ? L({ en: 'Sale', hi: 'बिक्री', hinglish: 'Sale' }) : ty === 'credit_sale' ? L(PM.udhaar.l) : L(KIND[kindOf({ type: ty })].l)])} />
      <label className="flex items-baseline gap-1 border-b-2 border-forest pb-1.5 focus-within:border-cash">
        <span className="text-[1.75rem] font-bold text-sub">₹</span>
        <input autoFocus value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" aria-label={t('amount')} placeholder="0" onKeyDown={(e) => e.key === 'Enter' && submit()}
          className="num min-w-0 flex-1 border-0 bg-transparent text-[2.75rem] font-extrabold tracking-[-.04em] outline-none" />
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
      {err && <p role="alert" className="m-0 rounded-[18px] bg-err-tint px-4 py-3 text-[0.875rem] font-semibold text-err">{err}</p>}
      <PrimaryButton disabled={!valid || busy} onClick={submit}><Check weight="bold" />{t('save')}</PrimaryButton>
    </Sheet>
  );
}

// ------------------------------------------------------------------ entry detail
function TxnSheet({ app, payload: x, close }) {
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
    setBusy(true);
    try {
      await api(`/api/transactions/${x.id}/reverse`, { method: 'POST', body: { request_id: rid(), reason: 'Reversed from entries' } });
      changed({ ...x, reversed: true, reversed_by_id: true });
      close(); await app.refresh();
      app.showToastUndo(L({ en: `Entry removed · ${R(x.amount_paise)}`, hi: `एंट्री हटाई · ${R(x.amount_paise)}`, hinglish: `Entry hatai · ${R(x.amount_paise)}` }), async () => {
        try {
          await api('/api/transactions', { method: 'POST', body: {
            request_id: rid(), type: x.type, amount: x.amount_paise / 100, customer_id: x.customer_id || undefined, category: x.category || undefined, payment_mode: x.payment_mode || undefined,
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
      const res = await api(`/api/transactions/${x.id}/correct`, { method: 'POST', body: { request_id: rid(), reason: 'Payment mode', changes: { payment_mode: to } } });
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
      const res = await api(`/api/transactions/${x.id}/correct`, { method: 'POST', body: { request_id: rid(), reason: 'Item price', changes: { items, amount } } });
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
          <span className="text-[0.875rem] font-semibold text-sub">{when}{x.bill_no != null ? ` · ${billNo(x.bill_no)}` : ''}</span>
          <span className="text-[0.875rem] text-sub">{[x.customer_name || x.supplier, by].filter(Boolean).join(' · ') || L(m.l)}</span>
        </div>
        <span className={cx('num shrink-0 text-[2.125rem] leading-none font-extrabold tracking-[-.04em]', k === 'rev' && 'line-through')} style={{ color: m.amt }}>{R(x.amount_paise)}</span>
      </div>
      {lines.length > 0 && (
        <div className="rounded-[20px] bg-chip px-3.5 py-1 [&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line-2">
          {lines.map((i, n) => {
            const a = i.amount_paise ?? (i.amount != null ? Math.round(i.amount * 100) : null);
            const nm = (i.name || '').split(' (')[0];
            const row = <><span className="font-semibold">{nm}{i.quantity != null && <span className="font-medium text-sub"> · {+Number(i.quantity).toFixed(2)} {i.unit || ''}</span>}</span><span className="num flex items-center gap-1.5 font-bold">{a != null ? inr(a) : <span className="text-sub">{L({ en: 'price?', hi: 'दाम?', hinglish: 'daam?' })}</span>}{canChange && <PencilSimple weight="bold" className="text-[0.875rem] text-sub" />}</span></>;
            if (!canChange || !x.type?.endsWith('sale')) return <div key={n} className="flex justify-between py-2.5 text-[0.9375rem]">{row}</div>;
            return (
              <div key={n} className="py-1">
                <button type="button" aria-expanded={pricing === n} onClick={() => { setPricing(pricing === n ? null : n); setPrice(a != null ? String(a / 100) : ''); }}
                  aria-label={L({ en: `Change price of ${nm}`, hi: `${nm} का दाम बदलें`, hinglish: `${nm} ka daam badlein` })}
                  className="flex w-full justify-between gap-3 border-0 bg-transparent px-0 py-1.5 text-left text-[0.9375rem] text-ink">{row}</button>
                {pricing === n && (
                  <div className="flex gap-2 pt-1 pb-1.5">
                    <label className="flex h-12 min-w-0 flex-1 items-center gap-1 rounded-full bg-white px-4 focus-within:outline-3 focus-within:outline-cash">
                      <span className="font-bold text-sub">₹</span>
                      <input autoFocus onFocus={(e) => e.target.select()} value={price} onChange={(e) => setPrice(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && setLinePrice(n)} inputMode="decimal"
                        aria-label={L({ en: `Price of ${nm}`, hi: `${nm} का दाम`, hinglish: `${nm} ka daam` })} className="num min-w-0 flex-1 border-0 bg-transparent text-[1rem] outline-none" />
                    </label>
                    <button type="button" disabled={busy} onClick={() => setLinePrice(n)} className="h-12 rounded-full border-0 bg-forest px-5 text-[1rem] font-bold text-lime">{L({ en: 'Save', hi: 'सेव', hinglish: 'Save' })}</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {pay ? (
        <>
          <span className="text-[0.875rem] font-semibold">{L({ en: 'Paid by', hi: 'भुगतान', hinglish: 'Payment' })}</span>
          <div className="grid grid-cols-3 gap-2">
            {['cash', 'upi', 'udhaar'].map((p) => {
              const pm = PM[p]; const on = pay === p;
              return (
                <button key={p} type="button" aria-pressed={on} onClick={() => setMode(p)} disabled={!canChange}
                  className="flex h-[52px] items-center justify-center gap-1.5 rounded-full border-0 text-[0.9375rem] font-bold" style={{ background: pm.tint, color: pm.fg, boxShadow: on ? `inset 0 0 0 2px ${pm.bg}` : 'none' }}>
                  <pm.Icon weight="duotone" />{L(pm.l)}
                </button>
              );
            })}
          </div>
          <span className="-mt-1.5 text-[0.875rem] text-sub">{!canChange ? L(KIND.rev.l) : pay === 'udhaar' ? L({ en: `On ${x.customer_name}'s khata`, hi: `${x.customer_name} के खाते में`, hinglish: `${x.customer_name} ke khate mein` }) : L({ en: 'Wrong mode? Tap the right one.', hi: 'गलत? सही वाला दबाइए।', hinglish: 'Galat? Sahi wala dabaiye.' })}</span>
        </>
      ) : x.type === 'expense' ? <span className="text-[0.9375rem] font-semibold">{L(CATEGORY[x.category] || CATEGORY.other)}</span> : null}
      {x.transcript && (
        <div className="flex items-start gap-2.5 rounded-[20px] bg-chip px-3.5 py-3">
          <Microphone weight="duotone" className="mt-0.5 shrink-0 text-forest" />
          <span className="flex-1 text-[0.9375rem] italic">“{x.transcript}”</span>
          <button type="button" aria-label={t('hearIt')} onClick={() => app.speak({ en: x.transcript, hi: x.transcript, hinglish: x.transcript, ta: x.transcript }, { force: true })} className="grid size-9 place-items-center rounded-full border-0 bg-white"><SpeakerHigh weight="duotone" /></button>
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => app.share(shareText)} className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full border-0 bg-paper text-[0.9375rem] font-bold"><ShareNetwork weight="duotone" />{t('share')}</button>
        {canChange && <button type="button" onClick={() => { close(); app.openSheet('entry', { type: x.type, mode: x.payment_mode, amount: x.amount_paise / 100, customerId: x.customer_id || '', category: x.category, supplier: x.supplier, date: x.business_date, corrects: x.id }); }} className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-full border-0 bg-paper text-[0.9375rem] font-bold"><PencilSimple weight="bold" />{t('edit')}</button>}
      </div>
      <div className={cx('grid gap-2.5', canChange ? 'grid-cols-[1fr_1.3fr]' : 'grid-cols-1')}>
        {canChange && <PrimaryButton tone="danger" className="h-14 text-[1rem]" disabled={busy} onClick={reverse}><Trash weight="duotone" />{L({ en: 'Delete', hi: 'हटाएँ', hinglish: 'Hatayein' })}</PrimaryButton>}
        <PrimaryButton className="h-14 text-[1rem]" onClick={close}>{t('done')}</PrimaryButton>
      </div>
      {canChange && <p className="m-0 text-center text-[0.8125rem] text-sub">{L({ en: 'Deleting keeps the original in the record and adds a reversal.', hi: 'हटाने पर मूल एंट्री रिकॉर्ड में रहती है।', hinglish: 'Hatane par original entry record mein rehti hai.' })}</p>}
    </Sheet>
  );
}

// ------------------------------------------------------------------ stock item
function ProductSheet({ app, payload: id, close }) {
  const { t, L, data } = app;
  const p = data.products.find((x) => x.id === id);
  const [kind, setKindState] = useState('add');
  const [q, setQState] = useState(1);
  // Saving only a new "warn me below" value must not add stock: count nothing until the
  // shopkeeper touches the stock controls.
  const [touched, setTouched] = useState(false);
  const setKind = (v) => { setTouched(true); setKindState(v); };
  const setQ = (v) => { setTouched(true); setQState(v); };
  const [low, setLow] = useState(p ? String(p.low_threshold) : '');
  const [req] = useState(rid);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (p && kind === 'set') setQState(+Number(p.quantity).toFixed(2)); else setQState(1); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return null;
  const stepBy = p.quantity >= 50 ? 5 : 1;
  async function submit() {
    if (!(q >= 0) || busy) return;
    setBusy(true);
    try {
      const r = await api('/api/stock', { method: 'POST', body: { request_id: req, product_id: p.id, kind: touched ? kind : 'add', quantity: touched ? Number(q) : 0, low_threshold: low === '' ? undefined : Number(low) } });
      close(); app.showToast(L({ en: `${p.name.split(' (')[0]} is now ${+Number(r.product.quantity).toFixed(2)} ${p.unit}`, hi: `${p.name.split(' (')[0]} अब ${+Number(r.product.quantity).toFixed(2)} ${p.unit}`, hinglish: `${p.name.split(' (')[0]} ab ${+Number(r.product.quantity).toFixed(2)} ${p.unit}` })); await app.refresh();
    } catch (e2) { app.showToast(e2.message, true); setBusy(false); }
  }
  return (
    <Sheet onClose={close} label={p.name}>
      <Title sub={`${L({ en: 'Now', hi: 'अभी', hinglish: 'Abhi' })}: ${+Number(p.quantity).toFixed(2)} ${p.unit}${p.is_low ? ` · ${L({ en: 'running low', hi: 'कम है', hinglish: 'kam hai' })}` : ''}`}>{p.name.split(' (')[0]}</Title>
      <Segmented className="mx-0" value={kind} onChange={setKind} label={L({ en: 'Stock change', hi: 'माल बदलाव', hinglish: 'Stock badlav' })}
        options={[['add', L({ en: 'Arrived +', hi: 'माल आया +', hinglish: 'Maal aaya +' })], ['set', L({ en: 'Count =', hi: 'गिनती =', hinglish: 'Ginti =' })], ['remove', L({ en: 'Remove −', hi: 'घटाएँ −', hinglish: 'Ghatayein −' })]]} />
      <div className="flex items-center justify-between gap-3">
        <span className="text-[0.9375rem] font-semibold">{L({ en: 'Quantity', hi: 'मात्रा', hinglish: 'Matra' })}</span>
        <Stepper value={`${q} ${p.unit}`} minW={84} onDec={() => setQ((v) => Math.max(0, +(v - stepBy).toFixed(2)))} onInc={() => setQ((v) => +(v + stepBy).toFixed(2))} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="ps-low" className="text-[0.9375rem] font-semibold">{L({ en: 'Warn me when below', hi: 'इससे कम हो तो बताएँ', hinglish: 'Isse kam ho to batayein' })}</label>
        <input id="ps-low" value={low} onChange={(e) => setLow(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className="num h-12 w-28 rounded-full border-0 bg-paper px-4 text-right text-[1rem] font-bold outline-none focus-visible:outline-3 focus-visible:outline-cash" />
      </div>
      <PrimaryButton disabled={busy} onClick={submit}><Check weight="bold" />{t('save')}</PrimaryButton>
      <button type="button" onClick={() => app.reorder(p)} className="flex h-12 items-center justify-center gap-1.5 rounded-full border-0 bg-paper text-[0.9375rem] font-bold"><ShareNetwork weight="duotone" />{t('reorder')} · WhatsApp</button>
    </Sheet>
  );
}

// ------------------------------------------------------------------ small sheets
function NewCustomer({ app, close }) {
  const { t, L } = app;
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  async function submit() {
    if (name.trim().length < 2) return;
    try { const c = await api('/api/customers', { method: 'POST', body: { name: name.trim(), note: note.trim() || null } }); close(); await app.refresh(); app.go('customer', { id: c.id }); } catch (e2) { app.showToast(e2.message, true); }
  }
  return (
    <Sheet onClose={close} label={t('addCustomer')}>
      <Title>{t('addCustomer')}</Title>
      <div className="flex flex-col gap-2"><Label htmlFor="nc-name">{L({ en: 'Name', hi: 'नाम', hinglish: 'Naam' })}</Label><input id="nc-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} className={inputCls} /></div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="nc-note">{L({ en: 'Note · optional', hi: 'पहचान · ज़रूरी नहीं', hinglish: 'Pehchaan · zaroori nahi' })}</Label>
        <input id="nc-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={L({ en: 'e.g. doodh wale', hi: 'जैसे "दूध वाले"', hinglish: 'Jaise "doodh wale"' })} className={inputCls} />
      </div>
      <PrimaryButton disabled={name.trim().length < 2} onClick={submit}><Check weight="bold" />{t('save')}</PrimaryButton>
    </Sheet>
  );
}

/** One book, many phones: the server is the book, so another phone just opens the same address. */
function OtherPhoneSheet({ app, close }) {
  const { t, L } = app;
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const urls = local ? (app.config?.lan_urls || []) : [location.origin];
  const url = urls[0];
  const secure = location.protocol === 'https:';
  async function copy() { try { await navigator.clipboard.writeText(url); app.showToast(t('copied')); } catch { app.showToast(url); } }
  const point = (text) => <li className="flex gap-2 text-[0.9375rem]"><Check weight="bold" className="mt-1 shrink-0 text-cash-ink" />{text}</li>;
  return (
    <Sheet onClose={close} label={t('otherPhone')}>
      <Title sub={t('otherPhoneS')}>{t('otherPhone')}</Title>
      {url ? (
        <div className="flex flex-col gap-1 rounded-[20px] bg-chip px-4 py-3.5">
          <span className="text-[0.875rem] text-sub">{local ? t('otherPhoneHow') : L({ en: 'Open this link:', hi: 'यह लिंक खोलिए:', hinglish: 'Yeh link kholiye:' })}</span>
          <span translate="no" className="text-[1.25rem] font-bold break-all select-all">{url.replace(/^https?:\/\//, '')}</span>
        </div>
      ) : <p className="m-0 flex gap-2 rounded-[20px] bg-chip px-4 py-3.5 text-[0.9375rem]"><Info weight="duotone" className="mt-0.5 shrink-0" />{L({ en: 'Could not find this computer’s Wi‑Fi address. On the other phone, open this computer’s IP address with :3000.', hi: 'इस कंप्यूटर का Wi‑Fi पता नहीं मिला। दूसरे फ़ोन पर इस कंप्यूटर का IP और :3000 खोलिए।', hinglish: 'Is computer ka Wi‑Fi pata nahi mila. Doosre phone par IP aur :3000 kholiye.' })}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {point(L({ en: 'Entries from every phone go straight into the same book.', hi: 'हर फ़ोन की एंट्री तुरंत एक ही बही में जुड़ती है।', hinglish: 'Har phone ki entry turant ek hi bahi mein judti hai.' }))}
        {point(L({ en: 'Offline entries wait on the phone and sync when it reconnects.', hi: 'नेट न हो तो फ़ोन पर रुकती है, बाद में अपने-आप जुड़ जाती है।', hinglish: 'Net na ho to phone par rukti hai, baad mein jud jaati hai.' }))}
        {!secure && point(L({ en: 'Phones block the mic on a plain Wi‑Fi link, so use Touch there. Voice needs an https link.', hi: 'Wi‑Fi लिंक पर फ़ोन माइक नहीं देता: वहाँ टच से एंट्री करें।', hinglish: 'Wi‑Fi link par phone mic nahi deta: wahan Touch se entry karein.' }))}
      </ul>
      {url && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={copy} className="flex h-14 items-center justify-center gap-1.5 rounded-full border-0 bg-paper text-[1rem] font-bold"><Copy weight="duotone" />{L({ en: 'Copy', hi: 'कॉपी', hinglish: 'Copy' })}</button>
          <PrimaryButton className="h-14 text-[1rem]" onClick={() => app.share(`${app.shop || 'Munshi'} — ${url}`)}><ShareNetwork weight="duotone" />{t('sendLink')}</PrimaryButton>
        </div>
      )}
    </Sheet>
  );
}

function DemoSheet({ app, close }) {
  const { t } = app;
  const phrases = ['2 kilo cheeni, 5 kilo aata aur 2 Parle-G, UPI se', 'Ramesh ne ₹500 ka samaan udhaar liya.', 'Mohan ne ₹300 purana udhaar wapas kar diya.', 'Aaj saade chaar hazaar ki sale hui aur ₹800 ka stock kharida.', 'Aaj meri total sale kitni hui?', 'Sabse zyada udhaar kis customer ka hai?', 'Suresh ne udhaar liya', 'Imran ne 150 ka saman liya', 'रमेश ने दो सौ रुपये वापस दिए', 'Ramesh ne 500 ka samaan liya, 200 diye baaki udhaar', 'Cheeni ke 5 packet bache hain', 'Kaun sa samaan khatam hone wala hai?', 'Aaj ka hisaab batao'];
  return (
    <Sheet onClose={close} label={t('demo')}>
      <Title sub={t('demoNote')}>{t('demo')}</Title>
      <div className="[&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line">
        {phrases.map((q) => (
          <button key={q} type="button" onClick={() => { close(); app.handleUtterance(q, 'demo'); }} className="flex w-full items-center gap-3 border-0 bg-transparent py-3 text-left">
            <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-lime-soft text-[1.0625rem] text-forest"><Microphone weight="fill" /></span>
            <span className="flex-1 text-[0.9375rem] font-semibold">“{q}”</span><CaretRight weight="bold" className="text-faint" />
          </button>
        ))}
      </div>
    </Sheet>
  );
}
