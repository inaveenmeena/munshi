import { useEffect, useRef, useState } from 'react';
import { Package, CaretRight, Receipt, WarningCircle, Truck, Trash, WhatsappLogo, Coins } from '@phosphor-icons/react';
import { api, rid, shortDate } from '../lib.js';
import { R, cx, Card, Rows, CircleButton, TopBar, PrimaryButton, Empty, ROW } from '../ui.jsx';
import { ArrowLeftIcon, PersonHero, PersonTools, HisaabLabel, pill, showPhoneNum } from './shared.jsx';

const SUP_TINT = { bill: 'bg-paper text-ink', paid: 'bg-cash-tint text-cash-ink', order: 'bg-paper text-forest', bought: 'bg-lime-soft text-forest' };

const SUP_AMT = { bill: '', paid: 'text-cash-ink', order: '', bought: '' };

const SUP_KIND = {
  order: { icon: Receipt, l: { en: 'Order sent', hi: 'ऑर्डर भेजा', hinglish: 'Order bheja' } },
  bill: { icon: Package, l: { en: 'Bill, to pay', hi: 'बिल, देना है', hinglish: 'Bill, dena hai' } },
  paid: { icon: Coins, l: { en: 'Paid', hi: 'पैसे दिए', hinglish: 'Paisa diya' } },
  bought: { icon: Truck, l: { en: 'Bought, paid', hi: 'माल ख़रीदा', hinglish: 'Maal kharida' } },
};

/** One supplier, laid out like a customer's khata: balance, two money pills, details, history, then Order. */
export function Supplier({ app }) {
  const { t, L } = app;
  const id = app.route.id;
  const [s, setS] = useState(null);
  const load = () => api('/api/suppliers/' + id).then(setS).catch(() => setS(false));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => app.go('stock', { tab: 'sup' });
  // arriving from a sent order: ask once how it was paid
  const asked = useRef(false);
  useEffect(() => {
    if (s && app.route.ask === 'order' && !asked.current) { asked.current = true; app.openSheet('supplierMoney', { supplier: s, kind: 'buy', afterOrder: true, amount: app.route.amount, onDone: setS }); }
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  if (s === null) return <div className="animate-fade"><TopBar title="" onBack={back} back={t('close')} /></div>;
  if (s === false) return <div><TopBar title="" onBack={back} back={t('close')} /><Empty icon={<WarningCircle weight="duotone" />} title={t('failed')} /></div>;
  const owe = s.owed_paise;
  const money = (kind) => app.openSheet('supplierMoney', { supplier: s, kind, onDone: setS });
  async function dropSupplier() {
    if (!(await app.confirm(L({ en: `Remove ${s.name}? Their saved orders go too. Money paid stays in Hisaab.`, hi: `${s.name} को हटाएँ? उनके ऑर्डर भी हटेंगे। दिए पैसे हिसाब में रहेंगे।`, hinglish: `${s.name} ko hatayein? Unke order bhi hatenge. Diye paise hisaab mein rahenge.` })))) return;
    try { await api(`/api/suppliers/${s.id}/remove`, { method: 'POST', body: {} }); back(); } catch (err) { app.showToast(err.message, true); }
  }
  return (
    <div className="flex min-h-[calc(100dvh-24px)] animate-in flex-col">
      <div className="flex items-center justify-between px-5 pt-1">
        <CircleButton label={t('close')} onClick={back}><ArrowLeftIcon /></CircleButton>
        <CircleButton label={L({ en: `WhatsApp ${s.name}`, hi: `${s.name} को WhatsApp`, hinglish: `${s.name} ko WhatsApp` })} onClick={() => app.whatsapp(s.phone, '')} className="text-[1.125rem] text-cash-ink"><WhatsappLogo weight="fill" /></CircleButton>
      </div>
      <PersonHero mine name={s.name} meta={showPhoneNum(s.phone)} owe={owe > 0} amount={owe}
        label={owe > 0 ? L({ en: 'You owe', hi: 'देना है', hinglish: 'Dena hai' }) : owe < 0 ? L({ en: 'Paid in advance', hi: 'पहले से दिया', hinglish: 'Advance diya' }) : L({ en: 'All square', hi: 'हिसाब बराबर', hinglish: 'Hisaab barabar' })} />
      <div className="mx-4 mt-5 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => money('buy')} className={cx(pill, 'bg-white text-ink shadow-card')}><Package weight="duotone" />{L({ en: 'Stock came', hi: 'माल आया', hinglish: 'Maal aaya' })}</button>
        <button type="button" onClick={() => money('paid')} className={cx(pill, 'bg-cash-tint text-cash-ink')}><Coins weight="duotone" />{L({ en: 'Pay', hi: 'चुकाएँ', hinglish: 'Chukayein' })}</button>
      </div>
      <PersonTools app={app} onEdit={() => app.openSheet('supplierEdit', { supplier: s, onDone: () => load() })} onRemove={owe === 0 ? dropSupplier : null} />
      <HisaabLabel app={app} />
      {s.history.length ? (
        <Card className="px-4">
          <Rows>
            {s.history.map((e) => {
              const k = SUP_KIND[e.kind]; const Icon = k.icon;
              const n = e.kind === 'order' ? e.text.split('\n').filter((x) => x.startsWith('•')).length : 0;
              return (
                <button key={e.id} type="button" onClick={() => app.go('supplierEntry', { id: s.id, entry: e.id })} className={ROW}>
                  <span className={cx('grid size-10 shrink-0 place-items-center rounded-[14px] text-[1.125rem]', SUP_TINT[e.kind])}><Icon weight="duotone" /></span>
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="text-row font-semibold">{L(k.l)}</span>
                    <span className="text-meta text-sub">{shortDate(e.business_date)}{n ? ` · ${n} ${L({ en: 'items', hi: 'सामान', hinglish: 'samaan' })}` : ''}</span>
                  </span>
                  {e.amount_paise != null && <span className={cx('num shrink-0 text-amount font-semibold', SUP_AMT[e.kind])}>{e.kind === 'paid' ? '−' : ''}{R(e.amount_paise)}</span>}
                  <CaretRight weight="bold" className="shrink-0 text-faint" aria-hidden="true" />
                </button>
              );
            })}
          </Rows>
        </Card>
      ) : <Empty icon={<Receipt weight="duotone" />} title={L({ en: 'Nothing yet', hi: 'अभी कुछ नहीं', hinglish: 'Abhi kuch nahi' })} sub={L({ en: 'Orders you send and stock that comes in show here.', hi: 'भेजे ऑर्डर और आया माल यहाँ दिखेगा।', hinglish: 'Bheje order aur aaya maal yahan dikhega.' })} />}
      {/* the one big action, where a customer's page keeps "Paise wapas mile" */}
      <div className="sticky bottom-0 z-[5] mt-auto bg-[linear-gradient(180deg,rgba(243,244,240,0),#F3F4F0_30%)] px-4 pt-3.5 pb-[max(22px,env(safe-area-inset-bottom))]">
        <PrimaryButton className="h-[58px] w-full" onClick={() => app.go('order', { supplier: s.id })}><WhatsappLogo weight="fill" />{L({ en: 'Send an order', hi: 'ऑर्डर भेजें', hinglish: 'Order bhejein' })}</PrimaryButton>
      </div>
    </div>
  );
}

/** One supplier entry: an order's full list, or a bill or payment, with what can be done to it. */
export function SupplierEntry({ app }) {
  const { t, L } = app;
  const { id, entry } = app.route;
  const [s, setS] = useState(null);
  useEffect(() => { api('/api/suppliers/' + id).then(setS).catch(() => setS(false)); }, [id, entry]);
  const back = () => app.go('supplier', { id });
  const e = s && s.history.find((x) => x.id === entry);
  if (s === null) return <div className="animate-fade"><TopBar title="" onBack={back} back={t('close')} /></div>;
  if (!e) return <div><TopBar title="" onBack={back} back={t('close')} /><Empty icon={<WarningCircle weight="duotone" />} title={L({ en: 'This entry is gone', hi: 'यह एंट्री नहीं मिली', hinglish: 'Yeh entry nahi mili' })} /></div>;
  const k = SUP_KIND[e.kind]; const Icon = k.icon;
  const lines = e.kind === 'order' ? e.text.split('\n').filter((x) => x.startsWith('•')).map((x) => x.slice(2)) : [];
  const total = e.kind === 'order' ? e.text.split('\n').find((x) => /^(Kul|Total|कुल):/.test(x)) : null;
  async function remove() {
    if (!(await app.confirm(L({ en: `Remove “${L(k.l)}”?`, hi: `“${L(k.l)}” हटाएँ?`, hinglish: `“${L(k.l)}” hatayein?` })))) return;
    try {
      await api(`/api/suppliers/${s.id}/entries/${e.id}/remove`, { method: 'POST', body: { request_id: rid() } });
      if (e.kind === 'paid') app.refresh();
      app.showToast(L({ en: 'Removed', hi: 'हटा दिया', hinglish: 'Hata diya' }));
      back();
    } catch (err) { app.showToast(err.message, true); }
  }
  return (
    <div className="flex min-h-[calc(100dvh-24px)] animate-in flex-col pb-6">
      <TopBar title={s.name} onBack={back} back={t('close')} />
      <div className="flex items-center gap-3.5 px-6 pt-5">
        <span className={cx('grid size-12 shrink-0 place-items-center rounded-[14px] text-[1.375rem]', e.kind === 'order' ? 'bg-white text-forest shadow-card' : SUP_TINT[e.kind])}><Icon weight="duotone" /></span>
        <span className="flex min-w-0 flex-col leading-tight">
          <h1 className="m-0 text-title font-semibold tracking-[-.02em]">{L(k.l)}</h1>
          <span className="text-body text-sub">{shortDate(e.business_date, 'long')}{lines.length ? ` · ${lines.length} ${L({ en: 'items', hi: 'सामान', hinglish: 'samaan' })}` : ''}</span>
        </span>
        {e.amount_paise != null && <span className={cx('num ml-auto text-title font-semibold', SUP_AMT[e.kind])}>{e.kind === 'paid' ? '−' : ''}{R(e.amount_paise)}</span>}
      </div>
      {lines.length > 0 && (
        <Card className="mt-4 px-4 py-1">
          <Rows>
            {lines.map((x, i) => { const [name, rest = ''] = x.split(/:\s*/); return (
              <div key={i} className="flex min-h-[48px] items-center gap-3 py-2">
                <span className="min-w-0 flex-1 truncate text-row font-semibold">{name}</span>
                <span className="num shrink-0 text-right text-body text-sub">{rest}</span>
              </div>
            ); })}
          </Rows>
          {total && <div className="-mx-4 flex items-baseline justify-between border-t border-line-2 px-4 pt-2.5 pb-2"><span className="text-body font-semibold">{L({ en: 'Order total', hi: 'ऑर्डर का कुल', hinglish: 'Order ka kul' })}</span><span className="num text-amount font-semibold">{total.split(':').slice(1).join(':').trim()}</span></div>}
        </Card>
      )}
      {e.kind === 'bought' && <p className="m-0 mx-6 mt-4 text-body text-sub">{L({ en: 'Paid on the spot. To change it, undo it from Hisaab.', hi: 'उसी समय चुकाया। बदलना हो तो हिसाब से वापस लें।', hinglish: 'Usi samay chukaya. Badalna ho to Hisaab se wapas lein.' })}</p>}
      <div className="mt-auto flex flex-col gap-2.5 px-4 pt-6">
        {e.kind === 'order' && <>
          <PrimaryButton className="h-[52px]" onClick={() => app.openSheet('supplierMoney', { supplier: s, kind: 'buy', afterOrder: true, onDone: () => back() })}><Package weight="duotone" />{L({ en: 'Stock came: note the bill', hi: 'माल आया: बिल लिखें', hinglish: 'Maal aaya: bill likhein' })}</PrimaryButton>
          <button type="button" onClick={() => app.whatsapp(s.phone, e.text)} className="press flex h-[52px] items-center justify-center gap-2 rounded-full border-0 bg-white text-row font-semibold text-forest shadow-card"><WhatsappLogo weight="fill" />{L({ en: 'Send again', hi: 'फिर भेजें', hinglish: 'Phir bhejein' })}</button>
        </>}
        {e.kind !== 'bought' && <button type="button" onClick={remove} className="press flex h-[52px] items-center justify-center gap-2 rounded-full border-0 bg-transparent text-body font-semibold text-udh-ink"><Trash weight="duotone" />{L({ en: 'Remove this entry', hi: 'यह एंट्री हटाएँ', hinglish: 'Yeh entry hatayein' })}</button>}
      </div>
    </div>
  );
}
