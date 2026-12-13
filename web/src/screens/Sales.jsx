import { useEffect, useState } from 'react';
import { MagnifyingGlass, Receipt } from '@phosphor-icons/react';
import { TYPE } from '../i18n.js';
import { api, istToday, addDays, shortDate } from '../lib.js';
import { PM, kindOf, payOf, live, R, Card, Rows, TopBar, Pill, Field, Empty } from '../ui.jsx';
import { EntryRow } from './shared.jsx';

export function Sales({ app }) {
  const { t, L } = app;
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');
  const [f, setF] = useState('all');
  useEffect(() => { api('/api/transactions?limit=400').then(setRows).catch(() => setRows([])); }, [app.data.todayTx]);
  const ql = q.trim().toLowerCase();
  const match = (x) => (f === 'all' || kindOf(x) === f) && (!ql || [x.customer_name, x.supplier, x.note, ...(x.items || []).map((i) => i.name), L(TYPE[x.type])].join(' ').toLowerCase().includes(ql));
  const groups = new Map();
  for (const x of (rows || []).filter(match)) { if (!groups.has(x.business_date)) groups.set(x.business_date, []); groups.get(x.business_date).push(x); }
  const today = istToday();
  const dayLabel = (d) => (d === today ? t('today') : d === addDays(today, -1) ? `${t('yesterday')} · ${shortDate(d)}` : shortDate(d, 'long'));
  return (
    <div className="">
      <TopBar title={t('allEntries')} onBack={() => app.go('home')} back={t('close')} />
      <Field className="mt-4" icon={<MagnifyingGlass weight="bold" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder={L({ en: 'Item or customer', hi: 'सामान या ग्राहक', hinglish: 'Samaan ya grahak' })} aria-label={t('search')} type="search" />
      <div className="mx-4 mt-3 flex flex-wrap gap-2">
        {[['all', L({ en: 'All', hi: 'सब', hinglish: 'Sab' })], ['cash', L(PM.cash.l)], ['upi', 'UPI'], ['udhaar', L(PM.udhaar.l)]].map(([k, l]) => (
          <Pill key={k} on={f === k} onClick={() => setF(k)} dot={k === 'all' ? null : PM[k].bg}>{l}</Pill>
        ))}
      </div>
      {rows === null ? <Empty icon={<Receipt weight="duotone" />} title={t('thinking')} /> : groups.size ? [...groups].map(([d, list]) => {
        const sales = list.filter((x) => live(x) && payOf(x));
        return (
          <section key={d}>
            <div className="flex items-baseline justify-between px-6 pt-5 pb-2">
              <h2 className="m-0 text-amount font-semibold">{dayLabel(d)}</h2>
              <span className="text-meta font-semibold text-sub">{L({ en: `${sales.length} ${sales.length === 1 ? 'sale' : 'sales'}`, hi: `${sales.length} बिक्री`, hinglish: `${sales.length} sale` })} · {R(sales.reduce((a, x) => a + x.amount_paise, 0))}</span>
            </div>
            <Card><Rows>{list.map((x) => <EntryRow key={x.id} x={x} app={app} />)}</Rows></Card>
          </section>
        );
      }) : <Empty icon={<Receipt weight="duotone" />} title={L({ en: 'Nothing found', hi: 'कुछ नहीं मिला', hinglish: 'Kuch nahi mila' })} sub={L({ en: 'Try another item or customer name', hi: 'कोई और सामान या नाम आज़माइए', hinglish: 'Koi aur samaan ya naam try kijiye' })} />}
    </div>
  );
}
