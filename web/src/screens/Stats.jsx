import { lazy, Suspense, useMemo, useState } from 'react';
import { TrendUp, TrendDown, CaretRight, CaretLeft, Receipt, SpeakerHigh } from '@phosphor-icons/react';
import { tr } from '../i18n.js';
import { api, istToday, addDays, shortDate } from '../lib.js';
import { PM, KIND, payOf, live, R, cx, Card, PageTitle, BigMoney, Segmented } from '../ui.jsx';
import { hourIST, minIST, name0, useRecent, splitOf, dayName, hourLabel } from './shared.jsx';
import { qtyFmt } from './stockRules.jsx';

// Recharts is big: it downloads only when the Hisaab tab first opens
const SalesChart = lazy(() => import('../SalesChart.jsx'));

export function Stats({ app }) {
  const { t, L, data } = app;
  // Din (one day, stepped back with the arrows), Hafta (7 days), Mahina (this month so far).
  // Ghar already shows today, so Din opens on yesterday.
  const [per, setPer] = useState('day');
  const today = istToday();
  const [day, setDay] = useState(() => addDays(istToday(), -1));
  const OLDEST = addDays(today, -60);
  // ten weeks back: a month and the month before, or any day of the last 60 against its week-ago twin
  const rows = useRecent(app, 70);
  const nowH = hourIST();
  const live7 = (rows || []).filter((x) => live(x) && payOf(x));
  // sales between two dates; a day that is today counts only up to `upTo` o'clock
  const sales = (from, to, upTo = 24) => live7.filter((x) => x.business_date >= from && x.business_date <= to && hourIST(x.created_at) < upTo).reduce((a, x) => a + x.amount_paise, 0);
  const back = (d) => addDays(d, -7);
  // today is set against last week's same day only up to this hour
  const prevDay = (d) => sales(back(d), back(d), d === today ? nowH + 1 : 24);
  const monthStart = `${today.slice(0, 8)}01`;
  // a month is set against the same weekdays 4 weeks back: calendar dates would mix in an extra Sunday
  const back4 = (d) => addDays(d, -28);
  const range = per === 'day' ? [day, day] : per === 'week' ? [addDays(today, -6), today] : [monthStart, today];
  const inRange = (rows || []).filter((x) => live(x) && x.business_date >= range[0] && x.business_date <= range[1]);
  const sumOf = (type) => inRange.filter((x) => x.type === type).reduce((a, x) => a + x.amount_paise, 0);
  // every figure here is for the chosen period; what is owed in all lives on Khata
  const s = { credit_sales: sumOf('credit_sale'), total_sales: sumOf('cash_sale') + sumOf('credit_sale'), collections: sumOf('collection'), expenses: sumOf('expense'), stock_purchases: sumOf('stock_purchase') };
  // bars: [label, this period, the period it is set against, key]
  const H = [8, 10, 12, 14, 16, 18, 20];
  const bucket = (x, h0) => hourIST(x.created_at) >= (h0 === 8 ? 0 : h0) && hourIST(x.created_at) < (h0 === 20 ? 24 : h0 + 2);
  const WEEKS = [[1, 7], [8, 14], [15, 21], [22, 28], [29, 31]];
  const dom = +today.slice(8);
  const bars = per === 'week'
    ? Array.from({ length: 7 }, (_, k) => addDays(today, k - 6)).map((d) => [String(+d.slice(8)), sales(d, d), prevDay(d), d])
    : per === 'month'
      // weeks of the month so far, each against the same weekdays 4 weeks back
      ? WEEKS.filter(([a]) => a <= dom).map(([a, b]) => {
        const to = `${today.slice(0, 8)}${String(Math.min(b, dom)).padStart(2, '0')}`; const from = `${today.slice(0, 8)}${String(a).padStart(2, '0')}`;
        return [`${a}–${Math.min(b, dom)}`, sales(from, to), sales(back4(from), back4(to)), a];
      })
      : H.map((h0) => [hourLabel(h0), live7.filter((x) => x.business_date === day && bucket(x, h0)).reduce((a, x) => a + x.amount_paise, 0), live7.filter((x) => x.business_date === back(day) && bucket(x, h0) && (day !== today || hourIST(x.created_at) <= nowH)).reduce((a, x) => a + x.amount_paise, 0), h0]);
  const prev = rows ? bars.reduce((a, b) => a + b[2], 0) : null;
  const diff = prev != null && (prev > 0 || s.total_sales > 0) ? s.total_sales - prev : null;
  const vs = per === 'week' ? L({ en: 'vs the 7 days before', hi: 'पिछले 7 दिन से', hinglish: 'pichhle 7 din se' })
    : per === 'month' ? L({ en: 'vs the same weekdays 4 weeks before', hi: '4 हफ़्ते पहले के इन्हीं दिनों से', hinglish: '4 hafte pehle ke inhi dino se' })
      : day === today ? L({ en: `vs last ${dayName(L, back(day))}, same time`, hi: `पिछले ${dayName(L, back(day))} से, इसी समय तक`, hinglish: `pichhle ${dayName(L, back(day))} se, isi samay tak` })
        : L({ en: `vs last ${dayName(L, back(day))}`, hi: `पिछले ${dayName(L, back(day))} से`, hinglish: `pichhle ${dayName(L, back(day))} se` });
  const names = per === 'week' ? { now: L({ en: 'These 7 days', hi: 'ये 7 दिन', hinglish: 'Ye 7 din' }), prev: L({ en: '7 days before', hi: 'पिछले 7 दिन', hinglish: 'Pichhle 7 din' }) }
    : per === 'month' ? { now: L({ en: 'This month', hi: 'यह महीना', hinglish: 'Is mahine' }), prev: L({ en: '4 weeks before', hi: '4 हफ़्ते पहले', hinglish: '4 hafte pehle' }) }
      : { now: dayName(L, day), prev: L({ en: `Last ${dayName(L, back(day))}`, hi: `पिछला ${dayName(L, back(day))}`, hinglish: `Pichhla ${dayName(L, back(day))}` }) };
  const best = bars.reduce((m, b) => (b[1] > m[1] ? b : m), bars[0]);
  const bestI = best[1] > 0 ? bars.indexOf(best) : -1;
  const mix = splitOf(inRange);
  const mixTotal = mix.cash + mix.upi + mix.udhaar;
  // money that really came in: cash and UPI sales plus udhaar paid back; udhaar given has not arrived yet
  const received = mix.cash + mix.upi + s.collections;
  // quick sales carry no items, so the best sellers cannot see them; say how much that is
  const loose = inRange.filter((x) => payOf(x) && !x.items?.length).reduce((a, x) => a + x.amount_paise, 0);
  // the period the best sellers are set against, matching the chart's comparison
  const prevRange = per === 'day' ? [back(day), back(day)] : per === 'week' ? [addDays(today, -13), addDays(today, -7)] : [back4(range[0]), back4(range[1])];
  const top = useMemo(() => {
    const byItem = (list) => {
      const m = {};
      for (const x of list) if (payOf(x)) for (const i of x.items || []) {
        const n = name0(i.name || i.product_name || ''); if (!n) continue;
        const a = i.amount_paise ?? (i.amount != null ? Math.round(i.amount * 100) : 0);
        m[n] = m[n] || { n, q: 0, u: i.unit || '', a: 0 }; m[n].q += Number(i.quantity) || 0; m[n].a += a;
      }
      return m;
    };
    // today is set against last week's same day only up to this minute
    const before = byItem(live7.filter((x) => x.business_date >= prevRange[0] && x.business_date <= prevRange[1] && (per !== 'day' || day !== today || minIST(x.created_at) <= minIST())));
    return Object.values(byItem(inRange)).sort((a, b) => b.a - a.a).slice(0, 4).map((x) => ({ ...x, was: before[x.n]?.a ?? 0 }));
  }, [rows, per, day]);
  async function hear() {
    const period = { key: per === 'day' ? (day === today ? 'today' : day === addDays(today, -1) ? 'yesterday' : 'day') : per === 'month' ? 'this_month' : 'week', from: range[0], to: range[1] };
    try { const a = await api('/api/ask', { method: 'POST', body: { query: { intent: 'daily_summary', period } } }); app.speak(a.text, { force: true }); app.showToast(tr(a.text, app.lang)); } catch (e) { app.showToast(e.message, true); }
  }
  const label = per === 'day' ? (day === today ? L({ en: 'Today so far', hi: 'आज अब तक', hinglish: 'Aaj ab tak' }) : L({ en: `${dayName(L, day)}, ${shortDate(day)}`, hi: `${dayName(L, day)}, ${shortDate(day)}`, hinglish: `${dayName(L, day)}, ${shortDate(day)}` }))
    : per === 'week' ? L({ en: 'Last 7 days', hi: 'पिछले 7 दिन', hinglish: 'Pichhle 7 din' }) : L({ en: 'This month so far', hi: 'इस महीने अब तक', hinglish: 'Is mahine ab tak' });
  return (
    <div className="animate-fade">
      <PageTitle>{L({ en: 'Stats', hi: 'हिसाब', hinglish: 'Hisaab', ta: 'புள்ளிவிவரம்' })}</PageTitle>
      <Segmented className="mt-3" value={per} onChange={setPer} label={L({ en: 'Period', hi: 'समय', hinglish: 'Samay' })} options={[['day', L({ en: 'Day', hi: 'दिन', hinglish: 'Din' })], ['week', L({ en: 'Week', hi: 'हफ़्ता', hinglish: 'Hafta' })], ['month', L({ en: 'Month', hi: 'महीना', hinglish: 'Mahina' })]]} />
      <section className="hero mx-4 mt-3 rounded-[24px] p-5">
        <div className="relative flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col">
            {per === 'day' ? (
              <div className="-ml-2 flex items-center">
                <button type="button" disabled={day <= OLDEST} onClick={() => setDay(addDays(day, -1))} aria-label={L({ en: 'Day before', hi: 'पिछला दिन', hinglish: 'Pichhla din' })} className="press grid size-9 place-items-center rounded-full border-0 bg-transparent text-white/80 disabled:opacity-30"><CaretLeft weight="bold" /></button>
                <h2 className="m-0 text-body font-semibold text-white/80" aria-live="polite">{label}</h2>
                <button type="button" disabled={day >= today} onClick={() => setDay(addDays(day, 1))} aria-label={L({ en: 'Next day', hi: 'अगला दिन', hinglish: 'Agla din' })} className="press grid size-9 place-items-center rounded-full border-0 bg-transparent text-white/80 disabled:opacity-30"><CaretRight weight="bold" /></button>
              </div>
            ) : <h2 className="m-0 text-body font-semibold text-white/80">{label}</h2>}
            <BigMoney paise={s.total_sales} size={44} />
          </div>
          <button type="button" onClick={hear} className="press flex h-10 shrink-0 items-center gap-1.5 rounded-full border-0 bg-white/10 px-3.5 text-meta font-semibold text-white"><SpeakerHigh weight="duotone" />{L({ en: 'Hear it', hi: 'सुनिए', hinglish: 'Suniye' })}</button>
        </div>
        {/* one comparison, in rupees, against the same days a week back */}
        <span className="relative mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-white/70">
          {diff !== null && diff !== 0 && <span className={cx('num flex h-7 items-center gap-0.5 rounded-full px-2.5 font-semibold', diff > 0 ? 'bg-lime text-forest' : 'bg-white/10 text-white')}>{diff > 0 ? <TrendUp weight="bold" /> : <TrendDown weight="bold" />}{R(Math.abs(diff))} {diff > 0 ? L({ en: 'more', hi: 'ज़्यादा', hinglish: 'zyada' }) : L({ en: 'less', hi: 'कम', hinglish: 'kam' })}</span>}
          {diff !== null ? vs : t('notProfit')}
        </span>
        {mix.n > 0 && <span className="num relative mt-2 block text-meta text-white/70">{L({ en: `${mix.n} bills · ${R(Math.round(s.total_sales / mix.n / 100) * 100)} a bill`, hi: `${mix.n} बिल · ${R(Math.round(s.total_sales / mix.n / 100) * 100)} हर बिल`, hinglish: `${mix.n} bill · ${R(Math.round(s.total_sales / mix.n / 100) * 100)} har bill` })}</span>}
        {/* each slot beside the same slot a week (or month) back; tap a pair to read both */}
        <Suspense fallback={<div className="h-[204px]" />}>
          <div className="relative mt-4">
            <SalesChart key={`${per}-${day}`} points={bars.map(([x, now, prev]) => ({ x, now, prev }))} best={bestI} fmt={R} names={names} />
          </div>
        </Suspense>
        {/* how it was paid: one split bar, no donut */}
        {mixTotal > 0 && (
          <div className="relative mt-4 border-t border-white/10 pt-4">
            <div className="flex h-2 gap-[3px]" aria-hidden="true">
              {['cash', 'upi', 'udhaar'].filter((k) => mix[k] > 0).map((k) => <span key={k} className="rounded-full" style={{ flex: mix[k], background: PM[k].dot || PM[k].bg }} />)}
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {['cash', 'upi', 'udhaar'].map((k) => (
                <span key={k} className={cx('flex flex-col leading-tight', k === 'udhaar' && 'items-end text-right', k === 'upi' && 'items-center text-center')}>
                  <span className="flex items-center gap-1.5 text-meta text-white/70"><span className="size-[7px] rounded-full" style={{ background: PM[k].dot || PM[k].bg }} />{L(PM[k].l)}</span>
                  <span className="num text-row font-semibold text-white">{R(mix[k])}</span>
                </span>
              ))}
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-white/10 pt-3">
              <span className="flex flex-col leading-tight"><span className="text-meta font-semibold text-white">{L({ en: 'Money in hand', hi: 'हाथ में आया', hinglish: 'Haath mein aaya' })}</span><span className="text-micro text-white/60">{L({ en: 'Cash + UPI + paid back', hi: 'कैश + UPI + वापस मिला', hinglish: 'Cash + UPI + wapas mila' })}</span></span>
              <span className="num text-row font-semibold text-lime">{R(received)}</span>
            </div>
          </div>
        )}
      </section>

      {/* the money that is not a sale, as a 2×2 grid */}
      <Card className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 py-4">
        {[[KIND.got, s.collections], [KIND.exp, s.expenses], [KIND.stock, s.stock_purchases, L({ en: 'Paid to suppliers', hi: 'सप्लायर को दिया', hinglish: 'Supplier ko diya' })], [KIND.udhaar, s.credit_sales, L({ en: 'New udhaar', hi: 'नया उधार', hinglish: 'Naya udhaar' })]].map(([m, v, l], n) => (
          <span key={n} className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl text-row" style={{ background: m.tint, color: m.fg }}><m.Icon weight="duotone" /></span>
            <span className="flex min-w-0 flex-col leading-tight"><span className="text-meta text-sub">{l || L(m.l)}</span><span className="num text-row font-semibold" style={{ color: m.amt }}>{R(v)}</span></span>
          </span>
        ))}
      </Card>

      {top.length > 0 && (
        <Card className="mt-3 px-4 py-1.5">
          <h2 className="m-0 flex items-baseline justify-between gap-3 pt-3 pb-1.5 text-row font-semibold">{L({ en: 'Best sellers', hi: 'सबसे ज़्यादा बिके', hinglish: 'Sabse zyada bike' })}<span className="text-meta font-normal text-sub">{L({ en: 'share of sales', hi: 'बिक्री में हिस्सा', hinglish: 'bikri mein hissa' })}</span></h2>
          {top.map((x) => {
            const ch = x.a - x.was;
            return (
              <div key={x.n} className="flex flex-col gap-1.5 border-t border-line py-2.5">
                <div className="flex items-center gap-2.5"><span className="flex-1 text-body font-semibold">{x.n}</span><span className="text-meta text-sub">{qtyFmt(x.q)} {x.u}</span><span className="num w-[76px] text-right text-body font-semibold">{R(x.a)}</span></div>
                <div className="flex items-center gap-2.5">
                  {/* the bar is the item's share of all sales in the period, so four bars never look like the whole */}
                  <span className="h-[5px] flex-1 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-[linear-gradient(90deg,var(--color-cash),var(--color-lime))]" style={{ width: `${Math.max(2, Math.round((x.a / Math.max(1, s.total_sales)) * 100))}%` }} /></span>
                  <span className={cx('num w-[76px] text-right text-meta font-semibold', ch > 0 ? 'text-cash-ink' : 'text-sub')}>{ch === 0 ? '—' : `${ch > 0 ? '↑' : '↓'} ${R(Math.abs(ch))}`}</span>
                </div>
              </div>
            );
          })}
          {loose > 0 && <p className="m-0 border-t border-line py-2.5 text-meta text-sub">{L({ en: `${R(loose)} sold without items (quick sales)`, hi: `${R(loose)} बिना सामान के (झटपट बिक्री)`, hinglish: `${R(loose)} bina item ke (jhatpat sale)` })}</p>}
        </Card>
      )}
      <button type="button" onClick={() => app.go('sales')} className="mx-4 mt-3 flex h-[52px] w-[calc(100%-32px)] items-center justify-center gap-2 rounded-full border-0 bg-white text-row font-semibold shadow-card"><Receipt weight="duotone" />{t('allEntries')}</button>
    </div>
  );
}
