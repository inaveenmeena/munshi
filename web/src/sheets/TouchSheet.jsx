import { useState } from 'react';
import { Check, CaretLeft } from '@phosphor-icons/react';
import { CATEGORY } from '../i18n.js';
import { inrR, rid, istToday, deviceName } from '../lib.js';
import { PM, KIND, cx, Sheet, PrimaryButton, Avatar } from '../ui.jsx';
import { PayButton } from '../talk/Payment.jsx';
import { Title, Chips, AmountLine, Keypad, CustomerList } from './controls.jsx';
import { useAdvanceCheck } from './entryReview.jsx';

export function TouchSheet({ app, payload = {}, close }) {
  const [checkAdvance, prompt] = useAdvanceCheck(app);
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
      if (!(await checkAdvance(body))) { setBusy(false); return; }
      const res = await app.post('/api/transactions', body);
      close();
      if (res) { app.announce(res); await app.refresh(); }
    } catch (e) { app.showToast(e.message, true); setBusy(false); }
  }
  const kinds = [['sale', L({ en: 'Sale', hi: 'बिक्री', hinglish: 'Sale' })], ['collection', L(KIND.got.l)], ['expense', L(KIND.exp.l)], ['stock_purchase', L(KIND.stock.l)]];
  // opened from a customer's khata: it is only ever "give udhaar" or "take money back"
  const fixed = !!payload.customerId && (start === 'sale' || start === 'collection');
  if (prompt) return prompt;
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
      {fixed ? (
        <Title sub={cust?.name}>{kind === 'collection' ? L({ en: 'Money received', hi: 'पैसे मिले', hinglish: 'Paise mile' }) : L({ en: 'Udhaar given', hi: 'उधार दिया', hinglish: 'Udhaar diya' })}</Title>
      ) : (
        <>
          <Chips value={kind} onChange={setKind} options={kinds} label={L({ en: 'What happened', hi: 'क्या हुआ', hinglish: 'Kya hua' })} />
          {cust && <span className="flex items-center gap-2 text-body font-semibold"><Avatar name={cust.name} size={28} />{cust.name}</span>}
        </>
      )}
      <AmountLine value={amt} label={t('amount')} />
      <Keypad value={amt} onChange={setAmt} label={t('amount')} />
      {fixed && kind === 'sale' ? (
        <PrimaryButton tone="forest" disabled={!ok || busy} onClick={() => submit('credit_sale', 'credit')}><Check weight="bold" />{L({ en: 'Add to khata', hi: 'खाते में लिखें', hinglish: 'Khate mein likhein' })}{ok ? ` ${inrR(Number(amt))}` : ''}</PrimaryButton>
      ) : fixed ? (
        <>
          <span className="text-meta font-semibold">{L({ en: 'How did they pay?', hi: 'पैसे कैसे दिए?', hinglish: 'Paise kaise diye?' })}</span>
          <div className={cx('grid grid-cols-2 gap-2 transition-opacity', !ok && 'opacity-40')}>
            <PayButton k="cash" app={app} onClick={() => submit('collection', 'cash')} />
            <PayButton k="upi" app={app} onClick={() => submit('collection', 'upi')} />
          </div>
        </>
      ) : kind === 'sale' ? (
        <>
          <span className="text-meta font-semibold">{L({ en: 'How did they pay?', hi: 'पैसे कैसे दिए?', hinglish: 'Paise kaise diye?' })}</span>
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
