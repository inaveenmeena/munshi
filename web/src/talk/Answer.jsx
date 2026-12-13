import { SpeakerHigh } from '@phosphor-icons/react';
import { inr } from '../lib.js';
import { Avatar } from '../ui.jsx';

export function Answer({ item, app }) {
  const { t, L } = app;
  const a = item.answer;
  const debtors = (a.intent === 'debtors_list' || a.intent === 'top_debtor') ? a.data?.debtors || [] : [];
  return (
    <div className="mx-4 flex animate-in flex-col gap-3 rounded-[28px] bg-white px-4 py-4 shadow-card">
      <p className="m-0 text-[1.125rem] leading-snug font-semibold text-pretty">{L(a.text)}</p>
      {!app.bill && a.customer_id && a.data?.customer && (
        <button type="button" className="min-h-11 rounded-full border-0 bg-lime-soft px-4 font-semibold text-forest"
          onClick={() => { app.closeTalk(); app.go('customer', { id: a.customer_id }); }}>
          {L({ en: 'Open account', hi: 'खाता खोलें', hinglish: 'Khata kholein' })} · {a.data.customer.name}
        </button>
      )}
      {!app.bill && a.intent === 'sales' && a.period?.key === 'today' && (
        <button type="button" className="min-h-11 rounded-full border-0 bg-lime-soft px-4 font-semibold text-forest"
          onClick={() => { app.closeTalk(); app.go('sales'); }}>
          {L({ en: 'View entries', hi: 'एंट्री देखें', hinglish: 'Entry dekhein' })}
        </button>
      )}
      {(a.needs === 'customer' || a.suggestions?.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {a.needs === 'customer' && a.data.candidates.map((c) => <button key={c.id} type="button" onClick={() => { app.closeTalk(); app.go('customer', { id: c.id }); }} className="h-10 rounded-full border-0 bg-paper px-4 text-[0.9375rem] font-semibold">{c.name}{c.note ? ` · ${c.note}` : ''}</button>)}
          {a.suggestions?.map((q) => <button key={q} type="button" onClick={() => app.handleUtterance(q, 'typed')} className="h-10 rounded-full border-0 bg-lime-soft px-4 text-[0.9375rem] font-semibold text-forest">{q}</button>)}
        </div>
      )}
      {debtors.length > 0 && (
        <div className="rounded-[20px] bg-chip px-3 [&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line-2">
          {debtors.slice(0, 5).map((c) => (
            <button key={c.id} type="button" onClick={() => { app.closeTalk(); app.go('customer', { id: c.id }); }} className="flex w-full items-center gap-3 border-0 bg-transparent py-2.5 text-left">
              <Avatar name={c.name} size={36} /><span className="flex-1 text-[0.9375rem] font-semibold">{c.name}</span><span className="num text-[0.9375rem] font-bold text-udh-ink">{inr(c.balance_paise)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[0.875rem] text-sub">{a.intent !== 'unknown_question' && a.intent !== 'not_tracked' ? `${t('fromRecords')}${item.engine?.startsWith('claude') ? ' · AI' : ''}` : ''}</span>
        <button type="button" onClick={() => app.speak(a.text, { force: true })} className="flex h-10 items-center gap-1.5 rounded-full border-0 bg-paper px-3.5 text-[0.875rem] font-bold"><SpeakerHigh weight="duotone" />{L({ en: 'Hear again', hi: 'फिर सुनाओ', hinglish: 'Phir sunao' })}</button>
      </div>
    </div>
  );
}
