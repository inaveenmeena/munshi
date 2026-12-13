import { useMemo } from 'react';
import { TrendUp, TrendDown, Handshake, Package, Calculator, CaretRight, Check, Microphone } from '@phosphor-icons/react';
import { istToday, addDays } from '../lib.js';
import { PM, payOf, live, R, cx, Logo, Card, Rows, BigMoney, sparkPath, initials } from '../ui.jsx';
import { hourIST, minIST, name0, useRecent, EntryRow, splitOf, dayName, hourLabel } from './shared.jsx';
import { useRates, stockView, stockTone } from './stockRules.jsx';
import { closeOf } from './dayClose.jsx';

export function Home({ app }) {
  const { t, L, data } = app;
  const s = data.snapshot.today;
  const split = splitOf(data.todayTx);
  const total = Math.round(s.total_sales / 100);
  // today so far is set against the same weekday last week up to this minute, like Hisaab's Din:
  // a part day against a whole day would read 'less' until evening
  const rows = useRecent(app, 8);
  const lastWk = addDays(istToday(), -7);
  const lwSales = (rows || []).filter((x) => x.business_date === lastWk && live(x) && payOf(x));
  const nowMin = minIST();
  const lwSoFar = lwSales.filter((x) => minIST(x.created_at) <= nowMin).reduce((a, x) => a + x.amount_paise, 0);
  const delta = rows && lwSoFar > 0 && s.total_sales > 0 ? Math.round(((s.total_sales - lwSoFar) / lwSoFar) * 100) : null;
  const lwDay = dayName(L, lastWk);
  const owe = data.customers.filter((c) => c.balance_paise > 0);
  const collect = owe.reduce((a, c) => a + c.balance_paise, 0);
  const rates = useRates(app);
  // Same rule as the Stock tab, so both screens agree on what is running low.
  const low = data.products.map((p) => stockView(p, rates)).filter((i) => i.crit || i.warn).sort((a, b) => (b.crit - a.crit) || ((a.days ?? 999) - (b.days ?? 999)));
  const h = hourIST();
  const greeting = new Date().toLocaleDateString(app.lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
  const closedToday = closeOf(app, istToday()) != null;
  const shown = data.todayTx.filter((x) => !x.reversed_by_id && !x.reverses_id);

  // Sales so far against last week's same day, on one 8 am to 10 pm scale: the gap shows ahead or behind.
  const spark = useMemo(() => {
    const climb = (list) => { const b = Array(15).fill(0); for (const x of list) b[Math.min(14, Math.max(0, hourIST(x.created_at) - 8))] += x.amount_paise; let run = 0; return b.map((v) => (run += v)); };
    const now = climb(data.todayTx.filter((x) => live(x) && payOf(x))).slice(0, Math.max(2, Math.min(15, h - 8 + 1)));
    const prev = climb(lwSales);
    const max = Math.max(now[now.length - 1], prev[14]);
    return { now: sparkPath(now, 300, 40, { max, slots: 15 }), prev: prev[14] > 0 ? sparkPath(prev, 300, 40, { max }) : null };
  }, [data.todayTx, h, rows]);

  return (
    <div className="animate-fade">
      <div className="flex items-center justify-between px-5 pt-1.5">
        <Logo />
        <button type="button" aria-label={t('settings')} onClick={() => app.go('settings')} className="grid size-11 place-items-center rounded-full border-0 bg-forest text-body font-semibold text-lime">{initials(app.shop || t('myShop'))}</button>
      </div>
      <p className="m-0 flex flex-col px-6 pt-5 pb-3 leading-tight"><span className="text-title font-semibold">{app.shop || t('myShop')}</span><span className="text-meta text-sub">{greeting}{app.config?.demo && <> · <strong className="font-semibold text-forest">{L({ en: 'Demo data', hinglish: 'Demo data', hi: 'नमूना डेटा', ta: 'மாதிரி தரவு' })}</strong></>}</span></p>

      {/* Hero: today's sales, the day's climb, and how it was paid. */}
      <section aria-labelledby="sales-h" className="hero mx-4 rounded-[24px] px-6 pt-6 pb-5 [animation-delay:.1s]">
        <span className="hero-dots" />
        <h2 id="sales-h" className="relative m-0 text-body font-semibold text-white/80">{t('todaysSales')}</h2>
        <BigMoney className="relative mt-1">{total.toLocaleString('en-IN')}</BigMoney>
        {/* one plain line: how many sales, and the change since yesterday in words */}
        {split.n === 0 ? (
          // no sale yet: the hero says how to start, instead of a row of empty zeros
          <button type="button" onClick={app.onMic} className="press relative mt-2 flex items-center gap-2 rounded-full border-0 bg-white/10 py-2 pr-4 pl-2 text-body font-semibold text-white">
            <span className="grid size-8 place-items-center rounded-full bg-lime text-forest"><Microphone weight="fill" /></span>
            {L({ en: 'Tap and say the first sale', hi: 'दबाइए और पहली बिक्री बोलिए', hinglish: 'Dabaiye aur pehli sale boliye', ta: 'தட்டி முதல் விற்பனையைச் சொல்லுங்கள்' })}
          </button>
        ) : (
        <p className="relative m-0 mt-1 flex flex-col items-start gap-1 text-body text-white/80">
          <span>{L({ en: `${split.n} ${split.n === 1 ? 'sale' : 'sales'}`, hi: `${split.n} बिक्री`, hinglish: `${split.n} sale`, ta: `${split.n} விற்பனை` })}</span>
          {delta !== null && delta !== 0 && (
            <span className={cx('flex items-center gap-1.5 font-semibold', delta > 0 ? 'text-lime' : 'text-white')}>
              {delta > 0 ? <TrendUp weight="bold" aria-hidden="true" /> : <TrendDown weight="bold" aria-hidden="true" />}
              {delta >= 100
                ? L({ en: `${+(s.total_sales / lwSoFar).toFixed(1)}× last ${lwDay} by now`, hi: `पिछले ${lwDay} इसी समय का ${+(s.total_sales / lwSoFar).toFixed(1)} गुना`, hinglish: `pichhle ${lwDay} isi samay ka ${+(s.total_sales / lwSoFar).toFixed(1)} guna`, ta: `கடந்த ${lwDay} இதே நேரத்தை விட ${+(s.total_sales / lwSoFar).toFixed(1)}×` })
                : delta > 0
                  ? L({ en: `${delta}% more than last ${lwDay} by now`, hi: `पिछले ${lwDay} इसी समय से ${delta}% ज़्यादा`, hinglish: `pichhle ${lwDay} isi samay se ${delta}% zyada`, ta: `கடந்த ${lwDay} இதே நேரத்தை விட ${delta}% அதிகம்` })
                  : L({ en: `${-delta}% less than last ${lwDay} by now`, hi: `पिछले ${lwDay} इसी समय से ${-delta}% कम`, hinglish: `pichhle ${lwDay} isi samay se ${-delta}% kam`, ta: `கடந்த ${lwDay} இதே நேரத்தை விட ${-delta}% குறைவு` })}
            </span>
          )}
        </p>
        )}
        {/* the day's climb beside last week's same day, only once there is a day to show */}
        {split.n >= 3 && (
          <svg viewBox="0 0 300 40" width="100%" height="40" preserveAspectRatio="none" className="relative mt-3 block overflow-visible" aria-hidden="true">
            <defs><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#C5F27A" stopOpacity=".3" /><stop offset="1" stopColor="#C5F27A" stopOpacity="0" /></linearGradient></defs>
            {spark.prev && <path d={spark.prev.d} fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" style={{ animation: 'm-fade .8s .2s both' }} />}
            <path d={spark.now.area} fill="url(#hg)" style={{ animation: 'm-fade 1.2s .4s both' }} />
            <path d={spark.now.d} fill="none" stroke="#C5F27A" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ strokeDasharray: 600, animation: 'm-line 1.4s .2s ease-out both' }} />
          </svg>
        )}
        {split.n >= 3 && (
          <div className="relative mt-1.5 h-4 text-micro text-white/60" aria-hidden="true">
            {[8, 12, 16, 20, 22].map((hr, i, a) => (
              <span key={hr} className="num absolute top-0" style={i === 0 ? { left: 0 } : i === a.length - 1 ? { right: 0 } : { left: `${((hr - 8) / 14) * 100}%`, transform: 'translateX(-50%)' }}>{hourLabel(hr)}</span>
            ))}
          </div>
        )}
        {split.n >= 3 && spark.prev && (
          <div className="relative mt-2 flex items-center gap-4 text-micro text-white/70">
            <span className="flex items-center gap-1.5"><span className="h-[3px] w-3 rounded-full bg-lime" aria-hidden="true" />{L({ en: 'Today', hi: 'आज', hinglish: 'Aaj', ta: 'இன்று' })}</span>
            <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-white/50" aria-hidden="true" />{L({ en: `Last ${lwDay}`, hi: `पिछला ${lwDay}`, hinglish: `Pichhla ${lwDay}`, ta: `கடந்த ${lwDay}` })}</span>
          </div>
        )}
        {split.n > 0 && <div className="relative mt-3.5 flex flex-col gap-3 border-t border-white/12 pt-3.5">
          <div className="flex h-2 gap-[3px]" aria-hidden="true">
            {['cash', 'upi', 'udhaar'].map((k) => <span key={k} className="rounded-full transition-[flex] duration-500" style={{ flex: split[k] || (split.n ? 0 : 1), background: PM[k].dot, opacity: split.n ? 1 : 0.25 }} />)}
          </div>
          <dl className="m-0 grid grid-cols-3">
            {['cash', 'upi', 'udhaar'].map((k) => (
              <div key={k} className="flex flex-col">
                <dt className="flex items-center gap-1.5 text-meta text-white/80"><span className="size-[7px] rounded-full" style={{ background: PM[k].dot }} />{L(PM[k].l)}</dt>
                <dd className="num m-0 text-amount font-semibold">{R(split[k])}</dd>
              </div>
            ))}
          </dl>
        </div>}
      </section>

      <div className="mx-4 mt-2.5 grid grid-cols-2 gap-2.5 [animation-delay:.18s]">
        <Tile onClick={() => app.go('khata')} icon={<Handshake weight="duotone" />} iconBg="var(--color-udh-tint)" iconFg="var(--color-udh-ink)"
          label={L({ en: 'To collect', hi: 'वसूलना है', hinglish: 'Vasoolna hai', ta: 'வசூலிக்க' })} value={R(collect)}
          sub={L({ en: `${owe.length} customers`, hi: `${owe.length} ग्राहक`, hinglish: `${owe.length} grahak` })} subColor="var(--color-udh-ink)" />
        {/* the words carry the worst item's light; the icon stays quiet so it never reads as udhaar */}
        {(() => { const tone = low.length ? stockTone(low[0], L) : stockTone({}, L); return (
        <Tile onClick={() => app.go('stock')} icon={<Package weight="duotone" />} iconBg="var(--color-paper)" iconFg="var(--color-forest)"
          label={L({ en: 'Running low', hi: 'कम है', hinglish: 'Kam hai', ta: 'குறைவு' })} value={L({ en: `${low.length} items`, hi: `${low.length} सामान`, hinglish: `${low.length} items` })}
          sub={low.length ? `${name0(low[0].name)}${low.length > 1 ? ` +${low.length - 1}` : ''}` : L({ en: 'All stocked', hi: 'सब भरा है', hinglish: 'Sab bhara hai' })} subColor={tone.ink} />); })()}
      </div>

      <button type="button" onClick={() => app.go(closedToday ? 'closed' : 'closeDay')} className="press lime-fade mx-4 mt-2.5 flex w-[calc(100%-32px)] items-center gap-3 rounded-[22px] border-0 px-3.5 py-3 text-left [animation-delay:.24s]">
        <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-forest text-amount text-lime">{closedToday ? <Check weight="bold" /> : <Calculator weight="duotone" />}</span>
        <span className="flex flex-1 flex-col leading-tight">
          <span className="text-row font-semibold">{closedToday ? t('dayClosed') : t('closeDay')}</span>
          <span className="text-meta text-lime-ink">{closedToday ? L({ en: 'See today’s summary', hi: 'आज का सार देखें', hinglish: 'Aaj ka summary dekhein' }) : L({ en: 'Count cash, takes a minute', hi: 'कैश गिनिए, एक मिनट लगेगा', hinglish: 'Cash giniye, ek minute lagega' })}</span>
        </span>
        <CaretRight weight="bold" className="text-amount text-forest" />
      </button>

      <div className="flex items-baseline justify-between px-6 pt-6 pb-1 [animation-delay:.3s]">
        <h2 className="m-0 text-title font-semibold tracking-[-.02em]">{t('today')}</h2>
        <button type="button" onClick={() => app.go('sales')} className="flex min-h-11 items-center gap-1 border-0 bg-transparent pl-3 text-body font-semibold text-forest">{t('seeAll')}<CaretRight weight="bold" className="text-meta" /></button>
      </div>
      {/* Home shows what stands: an undone entry and its undo stay in "See all", not here */}
      {shown.length ? (
        <Card className="mt-1 [animation-delay:.34s]"><Rows>{shown.slice(0, 5).map((x) => <EntryRow key={x.id} x={x} app={app} />)}</Rows></Card>
      ) : (
        <Card className="mt-1 py-5">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="text-amount font-semibold">{t('noEntries')}</span>
            <span className="text-meta text-sub">{t('trySaying')}</span>
            <div className="flex flex-wrap justify-center gap-2">
              {['2 kilo cheeni aur 1 Maggi, 100 rupaye cash', 'Ramesh ne 500 ka samaan udhaar liya', 'Mohan ne 300 wapas diye'].map((q) => (
                <button key={q} type="button" onClick={() => app.handleUtterance(q, 'demo')} className="rounded-full border-0 bg-lime-soft px-3.5 py-2 text-meta font-semibold text-forest">“{q}”</button>
              ))}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function Tile({ onClick, icon, iconBg, iconFg, label, value, sub, subColor }) {
  // label sits beside its icon, so the number starts one row higher (no empty band at the top)
  return (
    <button type="button" onClick={onClick} className="press flex flex-col gap-2 rounded-[20px] border-0 bg-white px-3.5 pt-3 pb-3.5 text-left shadow-tile">
      <span className="flex w-full items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-[11px] text-row" style={{ background: iconBg, color: iconFg }}>{icon}</span>
        {/* the whole tile is the button, so the label gets the width (Inter runs wider than Mukta did) */}
        <span className="min-w-0 flex-1 text-meta leading-tight font-semibold text-sub">{label}</span>
      </span>
      <span className="flex min-w-0 flex-col leading-[1.15]">
        <span className="num text-title font-semibold tracking-[-.03em]">{value}</span>
        <span className="truncate text-meta font-semibold" style={{ color: subColor || 'var(--color-sub)' }}>{sub}</span>
      </span>
    </button>
  );
}
