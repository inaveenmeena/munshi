import { useEffect, useState } from 'react';
import { Plus, Truck } from '@phosphor-icons/react';
import { api, shortDate } from '../lib.js';
import { R, cx, Card, Rows, Avatar, Empty, Summary, ROW } from '../ui.jsx';

export function Suppliers({ app }) {
  const { L, data } = app;
  const [list, setList] = useState(null);
  const load = () => api('/api/suppliers').then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, [data.snapshot]); // eslint-disable-line react-hooks/exhaustive-deps
  const owed = (list || []).reduce((a, s) => a + Math.max(0, s.owed_paise), 0);
  const add = () => app.openSheet('supplierEdit', { onDone: (s) => app.go('supplier', { id: s.id }) });
  return (
    <>
      {owed > 0 && (
        <Summary label={L({ en: 'You owe suppliers', hi: 'सप्लायरों को देना है', hinglish: 'Suppliers ko dena hai' })} amount={owed} symbol="var(--color-sub)" />
      )}
      {list === null ? null : list.length ? (
        <Card className="mt-3 px-4">
          <Rows>
            {list.map((s, k) => (
              <button key={s.id} type="button" onClick={() => app.go('supplier', { id: s.id })} className={ROW}>
                <Avatar name={s.name} size={44} />
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-row font-semibold">{s.name}</span>
                  <span className="text-meta text-sub">{s.last_order ? L({ en: `Last order ${shortDate(s.last_order)}`, hi: `आख़िरी ऑर्डर ${shortDate(s.last_order)}`, hinglish: `Last order ${shortDate(s.last_order)}` }) : L({ en: 'No order yet', hi: 'अभी कोई ऑर्डर नहीं', hinglish: 'Abhi koi order nahi' })}</span>
                </span>
                {/* same right edge as a Khata row: what is open, or Hisaab barabar */}
                <span className="flex flex-col items-end leading-tight">
                  <span className={cx(s.owed_paise ? 'num text-amount font-semibold' : 'text-meta font-semibold text-faint', s.owed_paise < 0 && 'text-cash-ink')}>{s.owed_paise ? R(Math.abs(s.owed_paise)) : L({ en: 'All square', hi: 'हिसाब बराबर', hinglish: 'Hisaab barabar' })}</span>
                  {s.owed_paise !== 0 && <span className="text-micro font-semibold text-sub">{s.owed_paise > 0 ? L({ en: 'to pay', hi: 'देना है', hinglish: 'dena hai' }) : L({ en: 'advance', hi: 'एडवांस', hinglish: 'advance' })}</span>}
                </span>
              </button>
            ))}
          </Rows>
        </Card>
      ) : <Empty icon={<Truck weight="duotone" />} title={L({ en: 'No suppliers yet', hi: 'अभी कोई सप्लायर नहीं', hinglish: 'Abhi koi supplier nahi' })} sub={L({ en: 'Add the people you order stock from, with their WhatsApp number.', hi: 'जिनसे माल मँगाते हैं, उन्हें WhatsApp नंबर के साथ जोड़िए।', hinglish: 'Jinse maal mangate hain, unhe WhatsApp number ke saath jodiye.' })} />}
      <button type="button" onClick={add} className="mx-4 mt-2.5 flex h-[52px] w-[calc(100%-32px)] items-center justify-center gap-2 rounded-full border-[1.5px] border-dashed border-line-3 bg-transparent text-row font-semibold"><Plus weight="bold" />{L({ en: 'Add supplier', hi: 'सप्लायर जोड़ें', hinglish: 'Supplier jodein' })}</button>
    </>
  );
}
