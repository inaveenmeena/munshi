import { useEffect, useRef, useState } from 'react';
import { CaretRight, Receipt, Plus, BellRinging, Truck, Lightbulb, PencilSimple, Tag, UsersThree, DeviceMobile, Translate, HandTap, StopCircle, SpeakerHigh, TextAa, ShieldCheck, DownloadSimple, Flask, Broadcast, ArrowCounterClockwise, Database, Microphone, QrCode, PhoneCall } from '@phosphor-icons/react';
import { CATEGORY, LANGS, SPEECH } from '../i18n.js';
import { isVpa } from '../upi.js';
import { workbook } from '../xlsx.js';
import { api, istToday, timeOf, store, itemsLine, deviceName } from '../lib.js';
import { PM, KIND, kindOf, payOf, live, Logo, Card, Rows, TopBar, SectionLabel, Segmented, Switch, initials, ROW } from '../ui.jsx';
import { REMIND_DEFAULT, reminderText, remindAfter, remindGap } from './reminders.jsx';

export function Settings({ app }) {
  const { t, L, config, engine } = app;
  const [shop, setShop] = useState(app.shop || '');
  const [upi, setUpi] = useState(app.upi || '');
  const upiBad = upi.trim() !== '' && !isVpa(upi);
  const [device, setDevice] = useState(store.get('device', ''));
  const [suppliers, setSuppliers] = useState(store.get('suppliers', false));
  const [after, setAfter] = useState(remindAfter());
  const [gap, setGap] = useState(remindGap());
  const [orderHead, setOrderHead] = useState(store.get('orderHead', ''));
  const sample = [...app.data.customers].sort((a, b) => b.balance_paise - a.balance_paise)[0];
  const [msg, setMsg] = useState(store.get('remindMsg', '') || L(REMIND_DEFAULT));
  const msgRef = useRef(null);
  const saveMsg = (v) => { setMsg(v); store.set('remindMsg', v.trim() === L(REMIND_DEFAULT) ? '' : v); };
  const insert = (tok) => {
    const el = msgRef.current; const a = el?.selectionStart ?? msg.length; const b = el?.selectionEnd ?? msg.length;
    saveMsg(msg.slice(0, a) + tok + msg.slice(b));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + tok.length, a + tok.length); });
  };
  const preview = reminderText(app, sample?.balance_paise > 0 ? sample : { name: 'Ramesh', balance_paise: 45000 }, msg);
  const missingAmt = !msg.includes('{rakam}');
  const days = (n) => L({ en: `${n} days`, hi: `${n} दिन`, hinglish: `${n} din` });
  // demo data: the server says whether the book holds the demo shop
  const [demoOn, setDemoOn] = useState(!!config?.demo);
  const [demoBusy, setDemoBusy] = useState(false);
  useEffect(() => setDemoOn(!!config?.demo), [config]);
  const engineLabel = { sarvam: 'Sarvam AI', browser: L({ en: 'Browser speech', hi: 'ब्राउज़र की आवाज़ पहचान', hinglish: 'Browser speech' }), none: L({ en: 'Not available, type instead', hi: 'उपलब्ध नहीं, लिखकर बताइए', hinglish: 'Available nahi, likhkar bataiye' }) }[engine];
  const [withSup, setWithSup] = useState(store.get('exportSuppliers', store.get('suppliers', false)));
  /** The whole book as an Excel file: a summary tab first, then one tab per part of the shop. */
  async function exportXlsx() {
    try {
      const [rows, sups] = await Promise.all([api('/api/transactions?limit=20000'), withSup ? api('/api/suppliers') : []]);
      const keep = rows.filter((x) => withSup || x.type !== 'stock_purchase');
      const rs = (p) => Math.round(p) / 100;
      const h = (en, hi, hinglish) => L({ en, hi, hinglish });
      const sum = (f) => keep.filter((x) => live(x) && f(x)).reduce((a, x) => a + x.amount_paise, 0);
      const owed = app.data.customers.reduce((a, c) => a + Math.max(0, c.balance_paise), 0);
      const dates = keep.map((x) => x.business_date).sort();
      const summary = [
        [h('What', 'क्या', 'Kya'), h('Amount (₹)', 'रकम (₹)', 'Rakam (₹)')],
        [h('Shop', 'दुकान', 'Dukaan'), app.shop || t('myShop')],
        [h('From', 'से', 'Se'), dates[0] || ''], [h('To', 'तक', 'Tak'), dates.at(-1) || ''],
        [h('Sales in cash', 'नकद बिक्री', 'Cash bikri'), rs(sum((x) => payOf(x) === 'cash'))],
        [h('Sales by UPI', 'UPI बिक्री', 'UPI bikri'), rs(sum((x) => payOf(x) === 'upi'))],
        [h('Sales on udhaar', 'उधार बिक्री', 'Udhaar bikri'), rs(sum((x) => payOf(x) === 'udhaar'))],
        [h('Total sales', 'कुल बिक्री', 'Kul bikri'), rs(sum((x) => !!payOf(x)))],
        [h('Udhaar got back', 'उधार वापस मिला', 'Udhaar wapas mila'), rs(sum((x) => x.type === 'collection'))],
        [h('Expenses', 'खर्चा', 'Kharcha'), rs(sum((x) => x.type === 'expense'))],
        ...(withSup ? [[h('Stock bought', 'माल ख़रीदा', 'Maal kharida'), rs(sum((x) => x.type === 'stock_purchase'))]] : []),
        [h('Customers owe now', 'ग्राहकों पर बाकी', 'Grahakon par baaki'), rs(owed)],
        ...(withSup ? [[h('You owe suppliers now', 'सप्लायरों को देना', 'Suppliers ko dena'), rs(sups.reduce((a, x) => a + Math.max(0, x.owed_paise), 0))]] : []),
      ];
      const entries = [[h('Bill', 'बिल', 'Bill'), h('Date', 'तारीख़', 'Tareekh'), h('Time', 'समय', 'Samay'), h('Kind', 'प्रकार', 'Kya'), h('Amount (₹)', 'रकम (₹)', 'Rakam (₹)'), h('Customer', 'ग्राहक', 'Grahak'), ...(withSup ? [h('Supplier', 'सप्लायर', 'Supplier')] : []), h('Items', 'सामान', 'Samaan'), h('Paid by', 'कैसे', 'Kaise'), h('Phone', 'फ़ोन', 'Phone'), h('Cancelled', 'रद्द', 'Radd')],
        ...keep.filter((x) => x.type !== 'reversal').map((x) => [x.bill_no ?? '', x.business_date, timeOf(x.created_at), L(KIND[kindOf({ ...x, reversed_by_id: null })].l), rs(x.amount_paise), x.customer_name || '', ...(withSup ? [x.supplier || ''] : []),
          (x.items || []).map((i) => itemsLine([i], 1)).join(', '), x.payment_mode ? L(PM[x.payment_mode]?.l || { en: x.payment_mode }) : '', x.device || '', x.reversed_by_id ? h('yes', 'हाँ', 'haan') : ''])];
      const khata = [[h('Customer', 'ग्राहक', 'Grahak'), h('Note', 'पहचान', 'Pehchaan'), h('Phone', 'फ़ोन', 'Phone'), h('Owes (₹)', 'बाकी (₹)', 'Baaki (₹)'), h('Last entry', 'आख़िरी एंट्री', 'Aakhri entry')],
        ...[...app.data.customers].sort((a, b) => b.balance_paise - a.balance_paise).map((c) => [c.name, c.note || '', c.phone ? `+${c.phone}` : '', rs(c.balance_paise), c.last_activity?.slice(0, 10) || ''])];
      const spend = [[h('Date', 'तारीख़', 'Tareekh'), h('Amount (₹)', 'रकम (₹)', 'Rakam (₹)'), h('For', 'किस पर', 'Kis par'), h('Paid to', 'किसे', 'Kise')],
        ...keep.filter((x) => live(x) && x.type === 'expense').map((x) => [x.business_date, rs(x.amount_paise), L(CATEGORY[x.category] || CATEGORY.other), x.supplier || ''])];
      const sheets = [
        { name: h('Summary', 'सारांश', 'Saransh'), rows: summary, widths: [26, 16] },
        { name: h('All entries', 'सब एंट्री', 'Sab entry'), rows: entries, widths: [6, 11, 9, 14, 11, 16, ...(withSup ? [16] : []), 36, 8, 14, 8] },
        { name: h('Udhaar khata', 'उधार खाता', 'Udhaar khata'), rows: khata, widths: [20, 20, 16, 12, 12] },
        { name: h('Expenses', 'खर्चा', 'Kharcha'), rows: spend, widths: [11, 11, 16, 16] },
      ];
      if (withSup) {
        sheets.push({ name: h('Suppliers', 'सप्लायर', 'Suppliers'), widths: [20, 16, 14, 12],
          rows: [[h('Supplier', 'सप्लायर', 'Supplier'), h('Phone', 'फ़ोन', 'Phone'), h('You owe (₹)', 'देना है (₹)', 'Dena hai (₹)'), h('Last order', 'आख़िरी ऑर्डर', 'Last order')], ...sups.map((x) => [x.name, x.phone ? `+${x.phone}` : '', rs(x.owed_paise), x.last_order || ''])] });
        sheets.push({ name: h('Stock bought', 'माल ख़रीदा', 'Maal kharida'), widths: [11, 11, 18, 8, 36],
          rows: [[h('Date', 'तारीख़', 'Tareekh'), h('Amount (₹)', 'रकम (₹)', 'Rakam (₹)'), h('Supplier', 'सप्लायर', 'Supplier'), h('Paid by', 'कैसे', 'Kaise'), h('Items', 'सामान', 'Samaan')],
            ...keep.filter((x) => live(x) && x.type === 'stock_purchase').map((x) => [x.business_date, rs(x.amount_paise), x.supplier || '', x.payment_mode ? L(PM[x.payment_mode]?.l || { en: x.payment_mode }) : '', (x.items || []).map((i) => itemsLine([i], 1)).join(', ')])] });
      }
      const url = URL.createObjectURL(new Blob([workbook(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a'); a.href = url; a.download = `munshi-${istToday()}.xlsx`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { app.showToast(e.message, true); }
  }
  async function switchDemo(on) {
    const ok = await app.confirm(on
      ? L({ en: 'Load the demo shop? Every entry in the book now is cleared first.', hi: 'डेमो दुकान भरें? अभी की सारी एंट्री पहले हट जाएँगी।', hinglish: 'Demo dukaan bharein? Abhi ki saari entries pehle hat jayengi.' })
      : L({ en: 'Turn demo data off? The book will be empty.', hi: 'डेमो डेटा बंद करें? खाता बिल्कुल ख़ाली हो जाएगा।', hinglish: 'Demo data band karein? Khata bilkul khaali ho jayega.' }),
    on ? L({ en: 'Load demo', hi: 'डेमो भरें', hinglish: 'Demo bharein' }) : L({ en: 'Clear all', hi: 'सब हटाएँ', hinglish: 'Sab hatayein' }));
    if (!ok) return;
    setDemoBusy(true);
    try {
      await api('/api/demo', { method: 'POST', body: { on } });
      setDemoOn(on);
      await app.refresh();
      app.showToast(on ? L({ en: 'Demo shop loaded: six weeks of entries', hi: 'डेमो दुकान भर दी: छह हफ़्ते की एंट्री', hinglish: 'Demo dukaan bhar di: chhe hafte ki entries' }) : L({ en: 'Book cleared', hi: 'खाता ख़ाली कर दिया', hinglish: 'Khata khaali kar diya' }));
    } catch (e) { app.showToast(e.message, true); } finally { setDemoBusy(false); }
  }
  const Row = ({ icon: I, title, sub, right, onClick }) => {
    const As = onClick ? 'button' : right ? 'label' : 'div'; // a label passes the tap to its switch
    return (
      <As type={onClick ? 'button' : undefined} onClick={onClick} className={ROW}>
        <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-paper text-amount text-forest"><I weight="duotone" /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-snug"><span className="text-row font-semibold">{title}</span>{sub && <span className="text-meta text-sub">{sub}</span>}</span>
        {right}{onClick && <CaretRight weight="bold" className="shrink-0 text-faint" />}
      </As>
    );
  };
  const saveUpi = () => {
    const v = upi.trim();
    if (v === (app.upi || '') || (v && !isVpa(v))) return;
    app.setUpi(v); app.showToast(t('saved'));
  };
  const saveShop = () => { if (shop.trim() !== (app.shop || '')) { app.setShop(shop.trim()); app.showToast(t('saved')); } };
  return (
    <div className="pb-6">
      <TopBar title={t('settings')} onBack={() => app.go('home')} back={t('close')} />
      <div className="mx-4 mt-4 flex items-center gap-3.5 rounded-[20px] bg-white p-5">
        <span className="grid size-[60px] shrink-0 place-items-center rounded-[20px] bg-forest text-title font-semibold text-lime">{initials(app.shop || t('myShop'))}</span>
        <label className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-meta text-sub">{t('shopName')}</span>
          <input value={shop} onChange={(e) => setShop(e.target.value)} onBlur={saveShop} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} placeholder={t('myShop')}
            className="min-w-0 border-0 bg-transparent p-0 text-title font-semibold outline-none" />
        </label>
        <PencilSimple weight="duotone" className="text-sub" aria-hidden="true" />
      </div>

      <SectionLabel>{L({ en: 'Shop', hi: 'दुकान', hinglish: 'Dukaan' })}</SectionLabel>
      <Card className="py-0.5"><Rows>
        <div className="flex items-center gap-3 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-paper text-amount text-forest"><DeviceMobile weight="duotone" /></span>
          <label className="flex min-w-0 flex-1 flex-col leading-tight"><span className="text-row font-semibold">{t('deviceName')}</span>
            <input value={device} onChange={(e) => { setDevice(e.target.value); store.set('device', e.target.value.trim()); }} placeholder={deviceName()} className="min-w-0 border-0 bg-transparent p-0 text-meta text-sub outline-none" /></label>
        </div>
        <div className="flex items-center gap-3 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-paper text-amount text-forest"><QrCode weight="duotone" /></span>
          <label className="flex min-w-0 flex-1 flex-col leading-tight"><span className="text-row font-semibold">{L({ en: 'UPI ID for reminders', hi: 'याद दिलाने के लिए UPI ID', hinglish: 'Reminder ke liye UPI ID' })}</span>
            <input value={upi} onChange={(e) => setUpi(e.target.value)} onBlur={saveUpi} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} placeholder={L({ en: 'Tap to add, e.g. shop@okaxis', hi: 'जोड़ें, जैसे dukaan@okaxis', hinglish: 'Daaliye, jaise dukaan@okaxis' })}
              inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={upiBad} aria-describedby="upi-help"
              className="min-w-0 border-0 bg-transparent p-0 text-meta font-semibold text-ink outline-none placeholder:font-normal placeholder:text-faint placeholder:italic" />
            <span id="upi-help" className={`text-meta ${upiBad ? 'font-semibold text-udh-ink' : 'text-faint'}`}>{upiBad
              ? L({ en: 'Looks wrong. A UPI ID is like name@bank.', hi: 'सही नहीं लगता। UPI ID ऐसा होता है: name@bank', hinglish: 'Sahi nahi lagta. UPI ID aisa hota hai: name@bank' })
              : L({ en: 'Reminders get a link that opens any UPI app with the amount.', hi: 'रिमाइंडर में लिंक जुड़ेगा, जिससे ग्राहक सीधे UPI से चुका सके।', hinglish: 'Reminder mein link judega, grahak seedha UPI se chuka sake.' })}</span></label>
        </div>
        <Row icon={UsersThree} title={t('otherPhone')} sub={L({ en: 'One book with family or staff', hi: 'परिवार या स्टाफ़ के साथ एक ही बही', hinglish: 'Parivaar ya staff ke saath ek hi bahi' })} onClick={() => app.openSheet('otherPhone')} />
        <Row icon={Tag} title={L({ en: 'Customers and items', hi: 'ग्राहक और सामान', hinglish: 'Grahak aur samaan' })} sub={L({ en: `${app.data.customers.length} customers · ${app.data.products.length} items`, hi: `${app.data.customers.length} ग्राहक · ${app.data.products.length} सामान`, hinglish: `${app.data.customers.length} grahak · ${app.data.products.length} items` })} onClick={() => app.go('khata')} />
      </Rows></Card>

      <SectionLabel>{L({ en: 'WhatsApp messages', hi: 'WhatsApp संदेश', hinglish: 'WhatsApp message' })}</SectionLabel>
      <Card className="py-0.5"><Rows>
        <div className="flex flex-col gap-2.5 py-3">
          <span className="flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-paper text-amount text-forest"><BellRinging weight="duotone" /></span><span className="flex flex-col gap-0.5 leading-snug"><span className="text-row font-semibold">{L({ en: 'Remind after', hi: 'कितने दिन बाद याद दिलाएँ', hinglish: 'Kitne din baad yaad dilayein' })}</span><span className="text-meta text-sub">{L({ en: 'Udhaar this old shows in Khata to remind', hi: 'इतना पुराना उधार खाते में याद दिलाने को दिखेगा', hinglish: 'Itna purana udhaar Khata mein yaad dilaane ko dikhega' })}</span></span></span>
          <Segmented className="mx-0" value={after} onChange={(v) => { setAfter(v); store.set('remindAfter', v); }} label={L({ en: 'Remind after', hi: 'कितने दिन बाद याद दिलाएँ', hinglish: 'Kitne din baad yaad dilayein' })} options={[3, 7, 15, 30].map((n) => [n, days(n)])} />
        </div>
        <div className="flex flex-col gap-2.5 py-3">
          <span className="flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-paper text-amount text-forest"><ArrowCounterClockwise weight="duotone" /></span><span className="flex flex-col gap-0.5 leading-snug"><span className="text-row font-semibold">{L({ en: 'Remind again after', hi: 'दोबारा कब याद दिलाएँ', hinglish: 'Dobara kab yaad dilayein' })}</span><span className="text-meta text-sub">{L({ en: 'After you send one, they hide this long', hi: 'भेजने के बाद इतने दिन नहीं दिखेंगे', hinglish: 'Bhejne ke baad itne din nahi dikhenge' })}</span></span></span>
          <Segmented className="mx-0" value={gap} onChange={(v) => { setGap(v); store.set('remindGap', v); }} label={L({ en: 'Remind again after', hi: 'दोबारा कब याद दिलाएँ', hinglish: 'Dobara kab yaad dilayein' })} options={[1, 3, 7].map((n) => [n, days(n)])} />
        </div>
        <div className="flex flex-col gap-2 py-3">
          <label htmlFor="remind-msg" className="text-meta font-semibold text-sub">{L({ en: 'Reminder message', hi: 'याद दिलाने का संदेश', hinglish: 'Yaad dilaane ka message' })}</label>
          <textarea id="remind-msg" ref={msgRef} rows={4} value={msg} onChange={(e) => saveMsg(e.target.value)} className="w-full resize-none rounded-[16px] border-[1.5px] border-line-2 bg-paper px-3.5 py-2.5 text-body leading-snug outline-none focus:border-forest" />
          <div className="flex flex-wrap gap-1.5">
            {[['{naam}', L({ en: 'name', hi: 'नाम', hinglish: 'naam' })], ['{rakam}', L({ en: 'amount', hi: 'रकम', hinglish: 'rakam' })], ['{dukaan}', L({ en: 'shop', hi: 'दुकान', hinglish: 'dukaan' })]].map(([tok, l]) => (
              <button key={tok} type="button" onClick={() => insert(tok)} className="press flex h-11 items-center gap-1 rounded-full border-0 bg-lime-soft px-3 text-meta font-semibold text-forest"><Plus weight="bold" />{l}</button>
            ))}
            {msg !== L(REMIND_DEFAULT) && <button type="button" onClick={() => saveMsg(L(REMIND_DEFAULT))} className="press ml-auto flex h-11 items-center gap-1 rounded-full border-0 bg-transparent px-2 text-meta font-semibold text-sub"><ArrowCounterClockwise weight="bold" />{L({ en: 'Reset', hi: 'पहले जैसा', hinglish: 'Pehle jaisa' })}</button>}
          </div>
          {missingAmt && <span className="text-meta font-semibold text-udh-ink">{L({ en: 'Tip: add the amount so they know how much.', hi: 'रकम जोड़ दें, ताकि पता रहे कितना देना है।', hinglish: 'Rakam jod dein, taaki pata rahe kitna dena hai.' })}</span>}
          <span className="mt-1 text-meta font-semibold text-sub">{L({ en: 'Customers get this', hi: 'ग्राहक को यह जाएगा', hinglish: 'Grahak ko yeh jaayega' })}</span>
          <p className="m-0 self-start rounded-[16px] rounded-tl-[4px] bg-cash-tint px-3.5 py-2.5 text-meta leading-snug break-words whitespace-pre-line text-ink">{preview}</p>
          {!app.upi && <span className="text-meta text-faint">{L({ en: 'Add your UPI ID above to put a pay link in it.', hi: 'ऊपर UPI ID डालें तो भुगतान का लिंक भी जुड़ेगा।', hinglish: 'Upar UPI ID daalein to pay link bhi judega.' })}</span>}
        </div>
        {suppliers && (
          <div className="flex items-center gap-3 py-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-paper text-amount text-forest"><Truck weight="duotone" /></span>
            <label className="flex min-w-0 flex-1 flex-col leading-tight"><span className="text-row font-semibold">{L({ en: 'Name on orders', hi: 'ऑर्डर पर नाम', hinglish: 'Order par naam' })}</span>
              <input value={orderHead} onChange={(e) => { setOrderHead(e.target.value); store.set('orderHead', e.target.value.trim()); }} placeholder={app.shop || t('myShop')} className="min-w-0 border-0 bg-transparent p-0 text-meta text-sub outline-none" /></label>
          </div>
        )}
      </Rows></Card>

      <SectionLabel>{L({ en: 'App', hi: 'ऐप', hinglish: 'App' })}</SectionLabel>
      <Card className="py-0.5"><Rows>
        <div className="flex flex-col gap-2.5 py-3">
          <span className="flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-paper text-amount text-forest"><Translate weight="duotone" /></span><span className="text-row font-semibold">{t('language')}</span></span>
          <Segmented className="mx-0" value={app.lang} onChange={app.setLang} label={t('language')} options={LANGS.map((l) => [l.id, l.label])} />
        </div>
        <div className="flex flex-col gap-2.5 py-3">
          <span className="flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-paper text-amount text-forest"><Microphone weight="duotone" /></span><span className="flex flex-col gap-0.5 leading-snug"><span className="text-row font-semibold">{L({ en: 'Speaking language', hi: 'बोलने की भाषा', hinglish: 'Bolne ki bhasha', ta: 'பேசும் மொழி' })}</span><span className="text-meta text-sub">{L({ en: 'Hindi includes Hinglish. Can differ from the screen.', hi: 'हिंदी में Hinglish भी। स्क्रीन से अलग हो सकती है।', hinglish: 'Hindi mein Hinglish bhi. Screen se alag ho sakti hai.' })}</span></span></span>
          <Segmented className="mx-0" value={app.speechLang} onChange={app.setSpeechLang} label={L({ en: 'Speaking language', hi: 'बोलने की भाषा', hinglish: 'Bolne ki bhasha', ta: 'பேசும் மொழி' })} options={SPEECH.map((x) => [x.id, L(x.label)])} />
        </div>
        <div className="flex flex-col gap-2.5 py-3">
          <span className="flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-paper text-amount text-forest"><HandTap weight="duotone" /></span><span className="flex flex-col leading-tight"><span className="text-row font-semibold">{t('modeQ')}</span><span className="text-meta text-sub">{t('modeHint')}</span></span></span>
          <Segmented className="mx-0" value={app.mode} onChange={app.setMode} label={t('modeQ')} options={[['voice', t('voiceMode')], ['touch', t('touchMode')]]} />
        </div>
        <Row icon={StopCircle} title={L({ en: 'Tap again when done', hi: 'बोलकर दोबारा दबाएँ', hinglish: 'Bolkar dobara dabayein' })} sub={app.tapStop ? L({ en: 'Pauses never cut you off', hi: 'रुकने पर माइक बंद नहीं होगा', hinglish: 'Rukne par mic band nahi hoga' }) : L({ en: 'Munshi stops when you pause', hi: 'रुकते ही मुंशी लिख लेगा', hinglish: 'Rukte hi Munshi likh lega' })} right={<Switch checked={app.tapStop} onChange={() => app.setTapStop(!app.tapStop)} label={L({ en: 'Tap again when done', hi: 'बोलकर दोबारा दबाएँ', hinglish: 'Bolkar dobara dabayein' })} />} />
        <Row icon={SpeakerHigh} title={L({ en: 'Munshi speaks back', hi: 'मुंशी बोलकर बताए', hinglish: 'Munshi bolkar bataye' })} sub={L({ en: 'Hear what was saved', hi: 'क्या लिखा, सुनिए', hinglish: 'Kya likha, suniye' })} right={<Switch checked={!app.muted} onChange={() => app.toggleMute()} label={t('sound')} />} />
        <Row icon={TextAa} title={L({ en: 'Larger text', hi: 'बड़े अक्षर', hinglish: 'Bade akshar' })} right={<Switch checked={app.bigText} onChange={(v) => app.setBigText(v)} label={L({ en: 'Larger text', hi: 'बड़े अक्षर', hinglish: 'Bade akshar' })} />} />
        <Row icon={Truck} title={L({ en: 'Supplier bills', hi: 'सप्लायर का हिसाब', hinglish: 'Supplier ka hisaab' })} sub={L({ en: 'Purchases and dues on the Maal page', hi: 'माल पेज पर ख़रीद और बकाया', hinglish: 'Maal page par kharid aur baaki' })} right={<Switch checked={suppliers} onChange={(v) => { store.set('suppliers', v); setSuppliers(v); }} label={L({ en: 'Supplier bills', hi: 'सप्लायर का हिसाब', hinglish: 'Supplier ka hisaab' })} />} />
        <div aria-disabled="true" className="opacity-50"><Row icon={PhoneCall} title={L({ en: 'Automated stock calls', hi: 'अपने आप स्टॉक ऑर्डर', hinglish: 'Automatic stock order' })}
          sub={L({ en: 'When stock runs low, Munshi orders from your supplier', hi: 'माल कम होते ही मुंशी सप्लायर को ऑर्डर देगा', hinglish: 'Maal kam hote hi Munshi supplier ko order dega' })}
          right={<span className="shrink-0 rounded-full bg-paper px-2.5 py-1 text-micro font-semibold text-sub">{L({ en: 'Coming soon', hi: 'जल्द आ रहा है', hinglish: 'Jald aa raha' })}</span>} /></div>
      </Rows></Card>

      <SectionLabel>{t('yourData')}</SectionLabel>
      <Card className="py-0.5"><Rows>
        <Row icon={ShieldCheck} title={t('trust')} sub={t('dataS')} />
        <Row icon={DownloadSimple} title={t('exportBook')} sub={L({ en: 'Excel file: summary, all entries, khata, expenses', hi: 'Excel फ़ाइल: सारांश, सब एंट्री, खाता, खर्चा', hinglish: 'Excel file: saransh, sab entry, khata, kharcha' })} onClick={exportXlsx} />
        <Row icon={Truck} title={L({ en: 'Include supplier accounts', hi: 'सप्लायर का हिसाब भी', hinglish: 'Supplier ka hisaab bhi' })} sub={L({ en: 'Adds supplier and stock-bought tabs', hi: 'सप्लायर और माल ख़रीद के टैब जुड़ेंगे', hinglish: 'Supplier aur maal kharid ke tab judenge' })} right={<Switch checked={withSup} onChange={(v) => { setWithSup(v); store.set('exportSuppliers', v); }} label={L({ en: 'Include supplier accounts', hi: 'सप्लायर का हिसाब भी', hinglish: 'Supplier ka hisaab bhi' })} />} />
        {config?.allow_reset && <Row icon={Database} title={L({ en: 'Demo data', hi: 'डेमो डेटा', hinglish: 'Demo data' })}
          sub={demoBusy ? L({ en: 'Working…', hi: 'हो रहा है…', hinglish: 'Ho raha hai…' }) : demoOn ? L({ en: 'A sample shop with six weeks of entries', hi: 'छह हफ़्ते की एंट्री वाली नमूना दुकान', hinglish: 'Chhe hafte ki entries wali sample dukaan' }) : L({ en: 'Off: only your own entries', hi: 'बंद: सिर्फ़ आपकी एंट्री', hinglish: 'Band: sirf aapki entries' })}
          right={<Switch checked={demoOn} onChange={(v) => !demoBusy && switchDemo(v)} label={L({ en: 'Demo data', hi: 'डेमो डेटा', hinglish: 'Demo data' })} />} />}
        <Row icon={Broadcast} title="Live demo" sub={L({ en: 'A walk through the sample shop: a voice sale, reports and questions. Tap to stop.', hi: 'नमूना दुकान की सैर: आवाज़ से बिक्री, हिसाब और सवाल। छूने पर रुकेगा।', hinglish: 'Sample dukaan ki sair: voice se sale, hisaab aur sawaal. Chhoone par rukega.' })} onClick={() => app.startTour()} />
        <Row icon={Flask} title={t('demo')} sub={L({ en: 'Tap a sentence instead of speaking', hi: 'बोलने की जगह वाक्य दबाइए', hinglish: 'Bolne ki jagah sentence dabaiye' })} onClick={() => app.openSheet('demo')} />
        <Row icon={Receipt} title={L({ en: 'Demo bill', hi: 'डेमो बिल', hinglish: 'Demo bill' })} sub={L({ en: 'Open a filled bill to try editing', hi: 'भरा हुआ बिल खोलकर बदलकर देखिए', hinglish: 'Bhara hua bill kholkar badalkar dekhiye' })} onClick={() => app.demoBill()} />
      </Rows></Card>

      <SectionLabel>{t('whatsLive')}</SectionLabel>
      <Card className="py-0.5"><Rows>
        <Row icon={Microphone} title={L({ en: 'Speech recognition', hi: 'आवाज़ पहचान', hinglish: 'Awaaz pehchaan' })} sub={engineLabel} />
        <Row icon={Broadcast} title="Sarvam AI" sub={!config ? '—' : config.speech?.sarvam ? L({ en: 'On', hi: 'चालू है', hinglish: 'Chalu hai', ta: 'இயக்கத்தில்' }) : L({ en: 'Off (no key), using phone speech', hi: 'बंद है (key नहीं), फ़ोन की आवाज़ चल रही है', hinglish: 'Band hai (key nahi), phone ki awaaz chal rahi hai', ta: 'அணைந்துள்ளது (key இல்லை)' })} />
        <Row icon={Lightbulb} title="Claude" sub={config?.llm?.message || '—'} />
      </Rows></Card>

      <div className="flex justify-center pt-6"><Logo className="h-[18px] opacity-50" /></div>
    </div>
  );
}
