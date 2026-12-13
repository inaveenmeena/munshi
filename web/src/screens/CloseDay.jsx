import { useRef, useState } from 'react';
import { Check, Lightbulb, PencilSimple, Coins, Scan } from '@phosphor-icons/react';
import { api, rid, istToday, addDays, timeOf, store, itemsLine, buzz } from '../lib.js';
import { PM, live, R, Card, Rows, TopBar, PrimaryButton, Stepper } from '../ui.jsx';
import { closeOf } from './dayClose.jsx';

const NOTES = [500, 200, 100, 50, 20, 10];

export function CloseDay({ app }) {
  const { t, L, data } = app;
  const key = 'drawer.' + istToday();
  const [d, setD] = useState(() => store.get(key, { notes: {}, coins: 0 }));
  // the drawer opens with what was counted at last close; a fixed figure would drift once the float changes
  const [opening, setOpening] = useState(() => { const last = closeOf(app, addDays(istToday(), -1)); return last ? Math.round(last.counted_paise / 100) : Number(store.get('openingCash', 2000)); });
  const [editOpen, setEditOpen] = useState(false);
  const [fixGone, setFixGone] = useState(false);
  const fixBusy = useRef(false);
  const upd = (next) => { setD(next); store.set(key, next); };
  const tx = data.todayTx.filter(live);
  const cashMode = (x) => x.payment_mode !== 'upi' && x.payment_mode !== 'credit';
  const cashIn = tx.filter((x) => (x.type === 'cash_sale' || x.type === 'collection') && cashMode(x)).reduce((a, x) => a + x.amount_paise, 0);
  const cashOut = tx.filter((x) => (x.type === 'expense' || x.type === 'stock_purchase') && cashMode(x)).reduce((a, x) => a + x.amount_paise, 0);
  const upi = tx.filter((x) => (x.type === 'cash_sale' || x.type === 'collection') && x.payment_mode === 'upi').reduce((a, x) => a + x.amount_paise, 0);
  const expected = opening * 100 + cashIn - cashOut;
  const counted = (NOTES.reduce((a, v) => a + v * (d.notes[v] || 0), 0) + (d.coins || 0)) * 100;
  const diff = counted - expected;
  const touched = counted > 0;
  // A short drawer often means a UPI sale marked as cash: offer the one that matches the gap.
  const suspect = touched && diff < 0 && !fixGone ? tx.find((x) => x.type === 'cash_sale' && cashMode(x) && x.amount_paise === -diff) : null;
  async function fix() {
    if (fixBusy.current) return; // a double tap would send a second correction
    fixBusy.current = true;
    try {
      await api(`/api/transactions/${suspect.id}/correct`, { method: 'POST', body: { request_id: rid(), reason: 'Close day: was UPI', changes: { payment_mode: 'upi' } } });
      app.showToast(L({ en: `Moved ${R(suspect.amount_paise)} to UPI`, hi: `${R(suspect.amount_paise)} UPI में गया`, hinglish: `${R(suspect.amount_paise)} UPI mein gaya` }));
      await app.refresh();
    } catch (e) { app.showToast(e.message, true); } finally { fixBusy.current = false; }
  }
  const [closing, setClosing] = useState(false);
  async function close() {
    if (closing) return;
    setClosing(true);
    try {
      // saved on the server, so every phone sees the day as closed; queued if offline
      const saved = await app.post('/api/closes', { request_id: rid(), business_date: istToday(), opening_paise: opening * 100, expected_paise: expected, counted_paise: counted, upi_paise: upi });
      if (!saved) { app.go('home'); return; }
      store.set('openingCash', opening);
      await app.refresh();
      buzz([20, 60, 20]);
      app.go('closed');
    } catch (e) { app.showToast(e.message, true); setClosing(false); }
  }
  const diffColor = !touched ? 'var(--color-sub)' : diff === 0 ? 'var(--color-cash-ink)' : diff < 0 ? 'var(--color-udh-ink)' : 'var(--color-upi-ink)';
  return (
    <div className="flex min-h-[calc(100dvh-24px)] animate-in flex-col">
      <TopBar title={t('closeDay')} onBack={() => app.go('home')} back={t('close')} />
      <p className="m-0 px-6 pt-3 text-body text-sub">{L({ en: 'Count the cash in your drawer', hi: 'गल्ले का कैश गिनिए', hinglish: 'Galle ka cash giniye' })}</p>
      <Card className="mt-3.5">
        <Rows>
          {NOTES.map((v) => {
            const n = d.notes[v] || 0;
            return (
              <div key={v} className="flex items-center gap-2.5 py-2">
                <span className="grid h-[34px] w-[60px] place-items-center rounded-lg bg-cash-tint text-meta font-semibold text-cash-ink shadow-[inset_0_0_0_1px_rgba(14,107,67,.14)]">₹{v}</span>
                <span className="num flex-1 text-meta text-sub">{R(v * n * 100)}</span>
                <Stepper value={n} minW={72} onSet={(x) => upd({ ...d, notes: { ...d.notes, [v]: x } })} label={L({ en: `₹${v} notes`, hi: `₹${v} के नोट`, hinglish: `₹${v} ke note` })} onDec={() => upd({ ...d, notes: { ...d.notes, [v]: Math.max(0, n - 1) } })} onInc={() => upd({ ...d, notes: { ...d.notes, [v]: n + 1 } })}
                  labelDec={L({ en: `One less ₹${v} note`, hi: `₹${v} का एक नोट कम`, hinglish: `₹${v} ka ek note kam` })} labelInc={L({ en: `One more ₹${v} note`, hi: `₹${v} का एक नोट और`, hinglish: `₹${v} ka ek note aur` })} />
              </div>
            );
          })}
          <div className="flex items-center gap-2.5 py-2">
            <span className="grid h-[34px] w-[60px] place-items-center rounded-lg bg-paper text-[1.125rem] text-sub"><Coins weight="duotone" /></span>
            <span className="flex-1 text-meta text-sub">{L({ en: 'Coins', hi: 'सिक्के', hinglish: 'Sikke' })}</span>
            <Stepper value={d.coins || 0} prefix="₹" minW={72} onSet={(x) => upd({ ...d, coins: x })} label={L({ en: 'Coins in rupees', hi: 'सिक्के, रुपये में', hinglish: 'Sikke, rupaye mein' })} onDec={() => upd({ ...d, coins: Math.max(0, (d.coins || 0) - 10) })} onInc={() => upd({ ...d, coins: (d.coins || 0) + 10 })} labelDec="−₹10" labelInc="+₹10" />
          </div>
        </Rows>
      </Card>
      <Card className="mt-3 flex flex-col gap-2.5 p-5">
        <div className="flex items-center justify-between text-row">
          <span className="text-sub">{t('openingCash')}</span>
          {editOpen ? (
            <input autoFocus inputMode="numeric" aria-label={t('openingCash')} value={opening || ''} onChange={(e) => setOpening(Number(e.target.value.replace(/\D/g, '')) || 0)} onBlur={() => setEditOpen(false)} onKeyDown={(e) => e.key === 'Enter' && setEditOpen(false)}
              className="num h-10 w-28 rounded-full border-0 bg-paper px-3 text-right font-semibold outline-none focus-visible:outline-3 focus-visible:outline-cash" />
          ) : <button type="button" onClick={() => setEditOpen(true)} className="num -my-2 flex min-h-10 items-center gap-1.5 border-0 bg-transparent p-0 font-semibold">{R(opening * 100)}<PencilSimple weight="bold" className="text-sub" /></button>}
        </div>
        <div className="flex justify-between text-row"><span className="text-sub">{L({ en: 'Cash in today', hi: 'आज नकद आया', hinglish: 'Aaj cash aaya' })}</span><span className="num font-semibold text-cash-ink">+ {R(cashIn)}</span></div>
        <div className="flex justify-between text-row"><span className="text-sub">{L({ en: 'Cash paid out', hi: 'नकद दिया', hinglish: 'Cash diya' })}</span><span className="num font-semibold">− {R(cashOut)}</span></div>
        <div className="flex justify-between text-row"><span className="text-sub">{L({ en: 'Cash should be', hi: 'कैश होना चाहिए', hinglish: 'Cash hona chahiye' })}</span><span className="num font-semibold">{R(expected)}</span></div>
        <div className="flex justify-between text-row"><span className="text-sub">{L({ en: 'You counted', hi: 'आपने गिना', hinglish: 'Aapne gina' })}</span><span className="num font-semibold">{R(counted)}</span></div>
        <div className="h-px bg-line" />
        <div className="flex items-center justify-between" aria-live="polite">
          <span className="text-amount font-semibold">{!touched ? L({ en: 'Count to check', hi: 'गिनकर मिलाइए', hinglish: 'Ginkar milaiye' }) : diff === 0 ? L({ en: 'All matches', hi: 'सब मिल गया', hinglish: 'Sab mil gaya' }) : diff < 0 ? L({ en: 'Short by', hi: 'कम है', hinglish: 'Kam hai' }) : L({ en: 'Extra', hi: 'ज़्यादा है', hinglish: 'Zyada hai' })}</span>
          <span className="num text-[1.875rem] font-semibold tracking-[-.035em] transition-colors" style={{ color: diffColor }}>{!touched ? '' : diff === 0 ? <Check weight="bold" /> : R(Math.abs(diff))}</span>
        </div>
      </Card>
      <Card className="mt-3 flex items-center gap-3 p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-[14px] text-[1.125rem]" style={{ background: PM.upi.tint, color: PM.upi.fg }}><Scan weight="duotone" /></span>
        <span className="flex flex-1 flex-col leading-tight"><span className="text-body font-semibold">{L({ en: 'UPI received today', hi: 'आज UPI में आया', hinglish: 'Aaj UPI mein aaya' })}</span><span className="text-meta text-sub">{L({ en: 'Check it matches your UPI app', hi: 'अपने UPI ऐप से मिलाइए', hinglish: 'Apne UPI app se milaiye' })}</span></span>
        <span className="num text-amount font-semibold">{R(upi)}</span>
      </Card>
      {suspect && (
        <div className="mx-4 mt-3 flex flex-col gap-2.5 rounded-[20px] bg-lime-soft px-5 py-4">
          <span className="flex items-center gap-1.5 text-meta font-semibold text-forest"><Lightbulb weight="duotone" />{L({ en: 'Maybe this is it', hi: 'शायद यह है', hinglish: 'Shayad yeh hai' })}</span>
          <span className="text-body leading-snug">{L({ en: `At ${timeOf(suspect.created_at)}, ${R(suspect.amount_paise)}${suspect.items?.length ? ` for ${itemsLine(suspect.items, 1)}` : ''} was marked Cash. Was it UPI?`, hi: `${timeOf(suspect.created_at)} बजे ${R(suspect.amount_paise)} नकद लिखा गया। क्या वह UPI था?`, hinglish: `${timeOf(suspect.created_at)} baje ${R(suspect.amount_paise)} cash likha gaya. Kya woh UPI tha?` })}</span>
          <div className="flex gap-2">
            <button type="button" onClick={fix} className="h-11 rounded-full border-0 bg-forest px-5 text-body font-semibold text-white">{L({ en: 'Yes, it was UPI', hi: 'हाँ, UPI था', hinglish: 'Haan, UPI tha' })}</button>
            <button type="button" onClick={() => setFixGone(true)} className="h-11 rounded-full border-0 bg-white px-5 text-body font-semibold">{L({ en: 'No', hi: 'नहीं', hinglish: 'Nahi' })}</button>
          </div>
        </div>
      )}
      <div className="sticky bottom-0 z-[5] mt-auto bg-[linear-gradient(180deg,rgba(243,244,240,0),#F3F4F0_30%)] px-4 pt-6 pb-[max(22px,env(safe-area-inset-bottom))]">
        <PrimaryButton className="h-[58px] w-full shadow-[0_14px_30px_-14px_rgba(15,59,43,.6)]" onClick={close} disabled={!touched}>
          {!touched || diff === 0 ? t('closeDay') : L({ en: `Close with ${R(Math.abs(diff))} ${diff < 0 ? 'short' : 'extra'}`, hi: `${R(Math.abs(diff))} ${diff < 0 ? 'कम' : 'ज़्यादा'} के साथ बंद करें`, hinglish: `${R(Math.abs(diff))} ${diff < 0 ? 'kam' : 'zyada'} ke saath band karein` })}<Check weight="bold" />
        </PrimaryButton>
        {!touched && <span className="mt-2 block text-center text-meta text-sub">{L({ en: 'Count the notes above, then close', hi: 'ऊपर नोट गिनिए, फिर बंद कीजिए', hinglish: 'Upar note giniye, phir band kijiye' })}</span>}
      </div>
    </div>
  );
}
