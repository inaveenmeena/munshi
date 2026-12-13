import { useEffect, useRef, useState } from 'react';
import { Handshake, Receipt, WarningCircle, ShareNetwork, WhatsappLogo, Coins } from '@phosphor-icons/react';
import { api, inr, rid, istToday, shortDate, deviceName, buzz } from '../lib.js';
import { live, R, cx, Card, Rows, CircleButton, TopBar, Empty } from '../ui.jsx';
import { EntryRow, ArrowLeftIcon, PersonHero, PersonTools, HisaabLabel, pill } from './shared.jsx';
import { owedDays, ageStatus, shareReminder, sendReminder } from './reminders.jsx';

export function Customer({ app }) {
  const { t, L } = app;
  const id = app.route.id;
  const [c, setC] = useState(null);
  const gotBusy = useRef(false);
  const gotReq = useRef({});
  const [gotBusyState, setGotBusyState] = useState(false);
  const load = () => api('/api/customers/' + id).then(setC).catch(() => setC(false));
  useEffect(() => { load(); }, [id, app.data.customers]); // eslint-disable-line react-hooks/exhaustive-deps
  if (c === null) return <div className="animate-fade"><TopBar title="" onBack={() => app.go('khata')} back={t('close')} /></div>;
  if (c === false) return <div><TopBar title="" onBack={() => app.go('khata')} back={t('close')} /><Empty icon={<WarningCircle weight="duotone" />} title={t('failed')} /></div>;
  const bal = c.balance_paise;
  async function got(paise) {
    // One tap, one entry: a busy flag stops double taps, and the request_id is kept per
    // amount so a retry of the same tap can never be counted twice.
    if (!(paise > 0) || gotBusy.current) return;
    gotBusy.current = true; setGotBusyState(true);
    const key = `${c.id}:${paise}:${bal}`;
    if (gotReq.current.key !== key) gotReq.current = { key, id: rid() };
    try {
      const res = await app.post('/api/transactions', { request_id: gotReq.current.id, type: 'collection', amount: paise / 100, customer_id: c.id, payment_mode: 'cash', business_date: istToday(), source: 'manual', device: deviceName(), language: app.lang });
      if (!res) return; // offline: kept on this phone
      gotReq.current = {};
      buzz([20, 60, 20]);
      app.toastAdd({ title: L({ en: `${R(paise)} received from ${c.name}`, hi: `${c.name} से ${R(paise)} मिले`, hinglish: `${c.name} se ${R(paise)} mile` }), description: `${L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' })} ${inr(res.customer?.balance_paise ?? bal - paise)}`, onUndo: () => app.undoSave({ saved: res.transaction }) });
      await app.refresh();
    } catch (e) { app.showToast(e.message, true); } finally { gotBusy.current = false; setGotBusyState(false); }
  }
  const remind = () => sendReminder(app, c);
  // "Dec 2026" reads better than a bare year; this month's customer is just new
  const since = c.created_at && c.created_at.slice(0, 7) !== istToday().slice(0, 7) ? new Date(c.created_at).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : null;
  async function removeMe() {
    if (!(await app.confirm(L({ en: `Remove ${c.name} from your khata? Past entries stay in Hisaab.`, hi: `${c.name} को खाते से हटाएँ? पुरानी एंट्री हिसाब में रहेंगी।`, hinglish: `${c.name} ko khate se hatayein? Purani entry hisaab mein rahengi.` })))) return;
    try { await api(`/api/customers/${c.id}/remove`, { method: 'POST', body: {} }); await app.refresh(); app.go('khata'); } catch (e) { app.showToast(e.message, true); }
  }
  return (
    <div className="flex min-h-[calc(100dvh-24px)] animate-in flex-col">
      <div className="flex items-center justify-between px-5 pt-1">
        <CircleButton label={t('close')} onClick={() => app.go('khata')}><ArrowLeftIcon /></CircleButton>
        {bal > 0 && (
          <span className="flex gap-2">
            <CircleButton label={L({ en: 'Share a reminder', hi: 'याद दिलाना शेयर करें', hinglish: 'Reminder share karein' })} onClick={() => shareReminder(app, c)} className="text-[1.125rem] text-forest"><ShareNetwork weight="duotone" /></CircleButton>
            <CircleButton label={L({ en: 'Send a reminder on WhatsApp', hi: 'WhatsApp पर याद दिलाएँ', hinglish: 'WhatsApp par yaad dilayein' })} onClick={remind} className="text-[1.125rem] text-cash-ink"><WhatsappLogo weight="fill" /></CircleButton>
          </span>
        )}
      </div>
      <PersonHero name={c.name} owe={bal > 0} amount={bal}
        meta={[c.note, since ? L({ en: `customer since ${since}`, hi: `${since} से ग्राहक`, hinglish: `${since} se grahak` }) : c.created_at && L({ en: 'New customer', hi: 'नया ग्राहक', hinglish: 'Naya grahak' })].filter(Boolean).join(' · ')}
        label={bal > 0 ? L({ en: 'To collect', hi: 'लेना है', hinglish: 'Lena hai' }) : bal < 0 ? t('advance') : L({ en: 'All square', hi: 'हिसाब बराबर', hinglish: 'Hisaab barabar' })} />
      {bal > 0 && (() => {
        // the same age the Khata row shows, plus the last time money came back
        // the page's own payload has no owed-since date; the Khata list row does
        const row = app.data.customers.find((x) => x.id === c.id) || c;
        const st = owedDays(row) != null ? ageStatus(row, L) : { m: '' };
        const paid = (c.history || []).filter((x) => x.type === 'collection' && live(x)).reduce((m, x) => (x.business_date > m ? x.business_date : m), '');
        const bits = [st.m, paid ? L({ en: `last paid ${shortDate(paid)}`, hi: `आख़िरी पैसा ${shortDate(paid)}`, hinglish: `aakhri paisa ${shortDate(paid)}` }) : L({ en: 'nothing paid back yet', hi: 'अभी तक कुछ वापस नहीं', hinglish: 'abhi tak kuch wapas nahi' })].filter(Boolean);
        return <p className="num m-0 mt-1.5 text-center text-meta font-semibold" style={{ color: st.tone?.ink || 'var(--color-sub)' }}>{bits.join(' · ')}</p>;
      })()}
      <div className="mx-4 mt-5 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => app.openSheet('touch', { type: 'credit_sale', customerId: c.id })} className={cx(pill, 'bg-udh-tint text-udh-ink')}><Handshake weight="duotone" />{L({ en: 'Gave udhaar', hi: 'उधार दिया', hinglish: 'Udhaar diya' })}</button>
        <button type="button" onClick={() => app.openSheet('touch', { type: 'collection', customerId: c.id })} className={cx(pill, 'bg-cash-tint text-cash-ink')}><Coins weight="duotone" />{L({ en: 'Money received', hi: 'पैसे मिले', hinglish: 'Paise mile' })}</button>
      </div>
      <PersonTools app={app} onEdit={() => app.openSheet('customerEdit', { customer: c, onDone: (x) => setC({ ...c, ...x }) })} onRemove={bal === 0 ? removeMe : null} />
      <HisaabLabel app={app} />
      {c.history.length ? (
        <Card className="px-4 py-1.5"><Rows>{c.history.filter((x) => x.type !== 'reversal').map((x) => <EntryRow key={x.id} x={{ ...x, customer_name: null }} app={app} showDate khata />)}</Rows></Card>
      ) : <Empty icon={<Receipt weight="duotone" />} title={L({ en: 'No entries yet', hi: 'अभी कोई एंट्री नहीं', hinglish: 'Abhi koi entry nahi' })} />}
      {bal > 0 && (
        <div className="sticky bottom-0 z-[5] mt-auto flex flex-col gap-2.5 bg-[linear-gradient(180deg,rgba(243,244,240,0),#F3F4F0_30%)] px-4 pt-3.5 pb-[max(22px,env(safe-area-inset-bottom))]">
          <span className="pl-1.5 text-meta font-semibold text-sub">{L({ en: 'Got money back', hi: 'पैसे वापस मिले', hinglish: 'Paise wapas mile' })}</span>
          <div className="flex gap-2">
            {[20000, 50000].filter((v) => v < bal).map((v) => <button key={v} type="button" disabled={gotBusyState} onClick={() => got(v)} className="press h-[58px] flex-1 rounded-full border-0 bg-white text-amount font-semibold shadow-card">{R(v)}</button>)}
            <button type="button" disabled={gotBusyState} onClick={() => got(bal)} className="press h-[58px] flex-[1.3] rounded-full border-0 bg-forest text-amount font-semibold text-lime">{L({ en: 'All', hi: 'पूरे', hinglish: 'Poore' })} {R(bal)}</button>
          </div>
        </div>
      )}
    </div>
  );
}
