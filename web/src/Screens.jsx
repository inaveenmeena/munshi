// Every full screen of the app. Layout and look follow the Munshi v4 Claude Design handoff.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  TrendUp, TrendDown, Handshake, Package, Calculator, CaretRight, CaretLeft, MagnifyingGlass, Receipt, Plus, Phone, BellRinging,
  WarningCircle, ArrowRight, Truck, Minus, X, Trash, ShareNetwork, Check, Lightbulb, Fire, PencilSimple, Tag, UsersThree, DeviceMobile, Translate, HandTap, StopCircle,
  SpeakerHigh, TextAa, ShieldCheck, WhatsappLogo, DownloadSimple, Flask, Broadcast, ArrowCounterClockwise, Database, Microphone, Coins, UserPlus, Scan, QrCode,
} from '@phosphor-icons/react';
import { TYPE, CATEGORY, LANGS, SPEECH, tr } from './i18n.js';
import { UNITS, UNIT_LIST } from './lineMath.js';
import { isVpa, payPageUrl } from './upi.js';
import { workbook } from './xlsx.js';
import { api, inr, rid, istToday, addDays, shortDate, timeOf, store, itemsLine, deviceName, billNo, buzz } from './lib.js';
import {
  PM, KIND, kindOf, payOf, live, R, digits, cx, Logo, Card, Rows, CircleButton, TopBar, PageTitle, SectionLabel, BigMoney, PrimaryButton, Pill,
  Segmented, Stepper, Switch, Avatar, Plate, Field, Empty, CheckBurst, useCountUp, sparkPath, initials,
  Summary, ROW,
} from './ui.jsx';

const hourIST = (iso) => Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(iso ? new Date(iso) : new Date()));
// minutes since midnight in India, for 'by this time of day' comparisons
const minIST = (iso) => { const [hh, mm] = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(iso ? new Date(iso) : new Date()).split(':').map(Number); return hh * 60 + mm; };
const daysSince = (d) => (d ? Math.max(0, Math.round((Date.parse(istToday()) - Date.parse(d)) / 864e5)) : null);
const name0 = (n = '') => n.split(' (')[0];

/** Entries from the last `days` days, fetched once per screen. */
function useRecent(app, days = 30) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    const from = addDays(istToday(), -(days - 1));
    api(`/api/transactions?from=${from}&limit=20000`).then((r) => setRows(r.filter((x) => x.business_date >= from))).catch(() => setRows([]));
  }, [app.data.todayTx, days]);
  return rows;
}

// ------------------------------------------------------------------ entry row
/** One ledger row: tinted plate, what and when, the amount in its money colour. */
export function EntryRow({ x, app, showDate = false, khata = false }) {
  const { L } = app;
  const k = kindOf(x);
  // on a customer's page money back lowers what they owe, so it reads as minus there
  const m = khata && k === 'got' ? { ...KIND[k], sign: '−' } : KIND[k];
  const struck = k === 'rev';
  // "+3" more items sits apart from the names, in its own colour, so truncation never eats it
  const more = x.items?.length > 2 ? x.items.length - 2 : 0;
  const title = x.items?.length ? itemsLine(x.items.slice(0, 2)) : x.customer_name || x.supplier || (x.type === 'expense' ? L(CATEGORY[x.category] || CATEGORY.other) : L(TYPE[x.type]));
  // on a customer's page the title already names the kind, so the meta line skips it
  const meta = [showDate ? shortDate(x.business_date) : timeOf(x.created_at), struck ? L(KIND.rev.l) : khata && !x.items?.length ? null : L(m.l), x.items?.length ? x.customer_name || x.supplier : null].filter(Boolean).join(' · ');
  return (
    <button type="button" onClick={() => app.openSheet('txn', x)} className={ROW}>
      <Plate k={k} />
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cx('truncate text-row font-semibold', struck && 'text-sub line-through')}>{title}</span>
          {more > 0 && <span className={cx('num shrink-0 rounded-full px-1.5 py-px text-micro font-semibold', struck ? 'bg-paper text-sub' : 'bg-lime-soft text-forest')} aria-label={L({ en: `and ${more} more`, hi: `और ${more}`, hinglish: `aur ${more}` })}>+{more}</span>}
        </span>
        <span className="truncate text-meta text-sub">{meta}</span>
      </span>
      <span className={cx('num text-amount font-semibold whitespace-nowrap', struck && 'line-through')} style={{ color: m.amt }}>{struck ? '' : `${m.sign} `}{inr(x.amount_paise)}</span>
    </button>
  );
}

/** Today's sales split by how they were paid. */
function splitOf(rows) {
  const s = { cash: 0, upi: 0, udhaar: 0, n: 0 };
  for (const x of rows) { const p = live(x) && payOf(x); if (p) { s[p] += x.amount_paise; s.n += 1; } }
  return s;
}

// ------------------------------------------------------------------ Home
export function Home({ app }) {
  const { t, L, data } = app;
  const s = data.snapshot.today;
  const split = splitOf(data.todayTx);
  const total = useCountUp(Math.round(s.total_sales / 100), 1300);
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
      <p className="m-0 flex flex-col px-6 pt-5 pb-3 leading-tight"><span className="text-title font-semibold">{app.shop || t('myShop')}</span><span className="text-meta text-sub">{greeting}</span></p>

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

// ------------------------------------------------------------------ All sales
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

// ------------------------------------------------------------------ Khata
// m: the line under the name; tone + label: the pill (no tone = quiet grey words)
// how long the udhaar has waited: since they last paid, or since it began (server: owed_since)
const owedDays = (c) => daysSince(c.balance_paise > 0 ? c.owed_since || c.last_activity : c.last_activity);
const redAfter = () => Math.max(15, 2 * remindAfter());
const ageStatus = (c, L) => {
  const d = owedDays(c);
  const since = d == null ? '' : d === 0 ? L({ en: 'Since today', hi: 'आज से', hinglish: 'Aaj se' }) : d === 1 ? L({ en: 'Since yesterday', hi: 'कल से', hinglish: 'Kal se' }) : L({ en: `For ${d} days`, hi: `${d} दिन से`, hinglish: `${d} din se` });
  if (c.balance_paise < 0) return { g: 'square', m: since, tone: TONE.green, label: L({ en: 'Advance', hi: 'एडवांस', hinglish: 'Advance' }) };
  if (c.balance_paise === 0) return { g: 'square', m: d == null ? '' : d === 0 ? L({ en: 'Came today', hi: 'आज आए', hinglish: 'Aaj aaye' }) : L({ en: `Last came ${d} days ago`, hi: `${d} दिन पहले आए`, hinglish: `${d} din pehle aaye` }), tone: TONE.green, label: L({ en: 'All square', hi: 'हिसाब बराबर', hinglish: 'Hisaab barabar' }) };
  if (d == null) return { g: 'new', m: L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' }) };
  if (d >= redAfter()) return { g: 'red', m: since, tone: TONE.red, label: L({ en: 'Ask now', hi: 'माँगिए', hinglish: 'Maangiye' }) };
  if (d >= remindAfter()) return { g: 'amber', m: since, tone: TONE.amber, label: L({ en: 'Remind', hi: 'याद दिलाएँ', hinglish: 'Yaad dilayein' }) };
  return { g: 'new', m: since, label: L({ en: 'New', hi: 'नया', hinglish: 'Naya' }) };
};

/** The udhaar reminder: amount, shop, and a UPI link when the shop's UPI ID is saved. */
// the shop's own wording, edited in Settings; {naam} {rakam} {dukaan} fill in per customer
const REMIND_DEFAULT = {
  hi: 'नमस्ते {naam} जी, {dukaan} में आपका {rakam} बाकी है। सुविधा हो तो चुका दीजिए। धन्यवाद।',
  hinglish: 'Namaste {naam} ji, {dukaan} mein aapka {rakam} baaki hai. Suvidha ho to chuka dijiye. Dhanyavaad.',
  en: 'Hello {naam}, your balance at {dukaan} is {rakam}. Please clear it when convenient. Thank you.',
};
export const fillReminder = (tpl, { naam, rakam, dukaan }) => tpl.replace(/\{naam\}/g, naam).replace(/\{rakam\}/g, rakam).replace(/\{dukaan\}/g, dukaan);
function reminderText(app, c, tpl = store.get('remindMsg', '')) {
  const { L } = app;
  const bal = c.balance_paise;
  const shop = app.shop || L({ en: 'our shop', hi: 'हमारी दुकान', hinglish: 'hamari dukaan' });
  const pay = payPageUrl(location.origin, { vpa: app.upi, name: app.shop || '', amount: bal / 100, note: `${c.name} udhaar` });
  return fillReminder(tpl.trim() || L(REMIND_DEFAULT), { naam: c.name, rakam: inr(bal), dukaan: shop })
    + (pay ? `\n\n${L({ en: 'Pay by UPI', hi: 'UPI से भुगतान करें', hinglish: 'UPI se pay karein' })}: ${pay}` : '');
}
/** Straight to their WhatsApp when the number is saved; otherwise ask for it once. */
/** The same reminder through the phone's share sheet, for any app. */
function shareReminder(app, c) {
  app.share(reminderText(app, c));
  store.set(`reminded.${c.id}`, istToday());
}
function sendReminder(app, c) {
  const text = reminderText(app, c);
  if (!c.phone) { app.openSheet('waNumber', { customer: c, text }); return; }
  app.whatsapp(c.phone, text);
  store.set(`reminded.${c.id}`, istToday());
}
// due a reminder: owes for 8+ days and was not reminded in the last 3
// both set in Settings: days of udhaar before a reminder shows, and days before the same customer shows again
const remindAfter = () => store.get('remindAfter', 7);
const remindGap = () => store.get('remindGap', 3);
const dueReminder = (c) => c.balance_paise > 0 && (owedDays(c) ?? 0) >= remindAfter() && (daysSince(store.get(`reminded.${c.id}`, '')) ?? 99) >= remindGap();

export function Khata({ app }) {
  const { t, L, data } = app;
  const [q, setQ] = useState('');
  // tapping a part of the lateness bar shows only those customers; tapping it again shows all
  const [only, setOnly] = useState(null);
  const [, rerender] = useState(0);
  const owe = data.customers.filter((c) => c.balance_paise > 0);
  const total = owe.reduce((a, c) => a + c.balance_paise, 0);
  const wk = data.snapshot.week;
  // one big balance can be most of what is owed; say so, since the groups hide it
  const biggest = owe.reduce((m, c) => (!m || c.balance_paise > m.balance_paise ? c : m), null);
  const bigShare = biggest && owe.length > 2 ? Math.round((biggest.balance_paise / total) * 100) : 0;
  const ql = q.trim().toLowerCase();
  const all = [...data.customers].sort((a, b) => b.balance_paise - a.balance_paise).map((c) => [c, ageStatus(c, L)]);
  const list = all.filter(([c]) => !ql || c.name.toLowerCase().includes(ql) || (c.note || '').toLowerCase().includes(ql) || (c.aliases || []).some((a) => a.toLowerCase().includes(ql)));
  const ra = remindAfter(); const rr = redAfter();
  const GROUPS = [
    ['red', L({ en: `${rr}+ days`, hi: `${rr}+ दिन`, hinglish: `${rr}+ din` }), TONE.red],
    ['amber', L({ en: `${ra}+ days`, hi: `${ra}+ दिन`, hinglish: `${ra}+ din` }), TONE.amber],
    ['new', L({ en: 'New', hi: 'नया', hinglish: 'Naya' }), null],
  ];
  const sumOf = (g) => all.filter(([c, st]) => st.g === g && c.balance_paise > 0).reduce((a, [c]) => a + c.balance_paise, 0);
  // newest on the left, oldest on the right, the way the days run
  const parts = [...GROUPS].reverse().map(([g, label, tone]) => ({ g, label, tone, sum: sumOf(g) }));
  const pick = (g) => setOnly((o) => (o === g ? null : g));
  const shown = [...GROUPS, ['square', L({ en: 'All square', hi: 'हिसाब बराबर', hinglish: 'Hisaab barabar' }), TONE.green]]
    .filter(([g]) => !only || only === g)
    .map(([g, label, tone]) => [g, label, tone, list.filter(([, st]) => st.g === g)])
    .filter(([, , , rows]) => rows.length);
  return (
    <div className="animate-fade">
      <PageTitle right={<button type="button" onClick={() => app.openSheet('newCustomer')} className="flex h-11 items-center gap-1.5 rounded-full border-0 bg-ink px-4 text-body font-semibold text-white"><Plus weight="bold" />{L({ en: 'Add', hi: 'जोड़ें', hinglish: 'Add' })}</button>}>{t('khataTitle')}</PageTitle>
      <section className="card-khata mx-4 mt-3.5 flex animate-in flex-col rounded-[24px] p-5">
        <h2 className="m-0 text-body font-semibold text-udh-ink">{L({ en: `To collect · ${owe.length} customers`, hi: `वसूलना है · ${owe.length} ग्राहक`, hinglish: `Vasoolna hai · ${owe.length} grahak`, ta: `வசூலிக்க · ${owe.length}` })}</h2>
        <BigMoney paise={total} size={44} symbolColor="var(--color-udh-mark)" />
        {/* which way it is going: money back against new udhaar over the same 7 days Hisaab calls 'Pichhle 7 din' */}
        {(wk.collections > 0 || wk.credit_sales > 0) && (
          <span className="mt-0.5 text-meta text-sub">
            {L({ en: 'Last 7 days:', hi: 'पिछले 7 दिन:', hinglish: 'Pichhle 7 din:' })} <b className="num font-semibold text-cash-ink">{R(wk.collections)}</b> {L({ en: 'back', hi: 'वापस', hinglish: 'wapas' })} · <b className="num font-semibold text-udh-ink">{R(wk.credit_sales)}</b> {L({ en: 'new udhaar', hi: 'नया उधार', hinglish: 'naya udhaar' })}
          </span>
        )}
        {total > 0 && (
          <>
            {/* how late the money is: one bar, the days run left to right; tap a part to see only those customers */}
            <div className="mt-5 flex h-2 gap-[3px]" aria-hidden="true">
              {parts.filter((p) => p.sum > 0).map((p) => (
                <span key={p.g} className="rounded-full transition-opacity duration-200" style={{ flex: p.sum, background: AGE_ON_RED[p.g], backgroundImage: p.g === 'red' ? 'repeating-linear-gradient(135deg, rgba(255,255,255,.4) 0 2px, transparent 2px 5px)' : undefined, opacity: only && only !== p.g ? 0.35 : 1 }} />
              ))}
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {parts.map((p) => (
                <button key={p.g} type="button" onClick={() => pick(p.g)} aria-pressed={only === p.g} disabled={!p.sum}
                  className={cx('press flex min-h-[52px] flex-col items-start justify-center gap-0.5 rounded-2xl border-0 px-3 py-1.5 text-left leading-tight transition-colors disabled:opacity-40', only === p.g ? 'bg-ink text-white' : 'bg-white/75 text-ink')}>
                  <span className={cx('flex items-center gap-1.5 text-meta', only === p.g ? 'text-white/75' : 'text-sub')}><span className="size-2 rounded-full" style={{ background: AGE_ON_RED[p.g] }} aria-hidden="true" />{p.label}</span>
                  <span className="num text-row font-semibold">{R(p.sum)}</span>
                </button>
              ))}
            </div>
            {bigShare >= 30 && <span className="num mt-3 text-meta text-sub">{L({ en: `${biggest.name} alone owes ${R(biggest.balance_paise)} (${bigShare}%)`, hi: `अकेले ${biggest.name} पर ${R(biggest.balance_paise)} (${bigShare}%)`, hinglish: `Akele ${biggest.name} par ${R(biggest.balance_paise)} (${bigShare}%)` })}</span>}
          </>
        )}
      </section>
      <Field className="mt-3" icon={<MagnifyingGlass weight="bold" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder={L({ en: 'Name', hi: 'नाम', hinglish: 'Naam' })} aria-label={t('search')} type="search" />
      {shown.length ? shown.map(([g, label, tone, rows]) => (
        <StatusGroup key={g} tone={tone} label={label} count={rows.length} extra={g === 'square' ? null : R(rows.reduce((a, [c]) => a + Math.max(0, c.balance_paise), 0))}>
          {rows.map(([c, st]) => (
            <div key={c.id} className="flex items-center gap-2">
              <button type="button" onClick={() => app.go('customer', { id: c.id })} className={cx('flex min-h-[64px] min-w-0 flex-1 items-center gap-3 border-0 bg-transparent py-3 text-left', ROW_PRESS)}>
                <Avatar name={c.name} size={40} ring={g === 'red' || g === 'amber' ? tone.ring : null} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
                  <span className="truncate text-row font-semibold">{c.name}</span>
                  {(c.note || (g === 'square' && st.m)) && <span className="truncate text-meta text-sub">{c.note || st.m}</span>}
                </span>
                {c.balance_paise > 0 && (
                  <span className="flex shrink-0 flex-col items-end leading-tight">
                    <span className="num text-amount font-semibold">{R(c.balance_paise)}</span>
                    {st.m && <span className={cx('text-meta', tone && 'font-semibold')} style={{ color: tone?.ink || 'var(--color-sub)' }}>{st.m}</span>}
                  </span>
                )}
                {c.balance_paise < 0 && <span className="flex shrink-0 flex-col items-end leading-tight"><span className="num text-row font-semibold" style={{ color: TONE.green.ink }}>{R(-c.balance_paise)}</span><span className="text-micro text-faint">{L({ en: 'advance', hi: 'एडवांस', hinglish: 'advance' })}</span></span>}
              </button>
              {/* a nudge is due: a round WhatsApp button, quiet for a few days after it is sent */}
              {dueReminder(c) && <button type="button" onClick={() => { sendReminder(app, c); rerender((n) => n + 1); }} aria-label={L({ en: `Remind ${c.name} on WhatsApp`, hi: `${c.name} को WhatsApp पर याद दिलाएँ`, hinglish: `${c.name} ko WhatsApp par yaad dilayein` })}
                className="press grid size-11 shrink-0 place-items-center rounded-full border-0 bg-cash-tint text-[1.25rem] text-cash-ink"><WhatsappLogo weight="fill" /></button>}
            </div>
          ))}
        </StatusGroup>
      )) : (
        <Empty icon={<UserPlus weight="duotone" />} title={L({ en: 'No customer found', hi: 'कोई ग्राहक नहीं मिला', hinglish: 'Koi grahak nahi mila' })} sub={only ? null : L({ en: 'Say “Deepak ne 200 udhaar liya” to open a new khata.', hi: 'बोलिए "दीपक ने 200 उधार लिया" — नया खाता खुल जाएगा।', hinglish: 'Boliye "Deepak ne 200 udhaar liya" — naya khata khul jayega.' })} />
      )}
      <button type="button" onClick={() => app.openSheet('newCustomer')} className="press mx-4 mt-3 flex h-[52px] w-[calc(100%-32px)] items-center justify-center gap-2 rounded-full border-2 border-dashed border-line-3 bg-transparent text-row font-semibold text-forest"><UserPlus weight="bold" />{L({ en: 'Add a customer', hi: 'नया ग्राहक जोड़ें', hinglish: 'Naya grahak jodein' })}</button>
    </div>
  );
}

// ------------------------------------------------------------------ Customer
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
const ArrowLeftIcon = () => <ArrowRight weight="bold" className="rotate-180" />;

// ------------------------------------------------------------------ Stock
/** Units sold per day over the last week, per product, from the bill lines. */
function useRates(app) {
  // the 7 full days before today: today is only part of a day and would make stock look safer
  const rows = useRecent(app, 8);
  return useMemo(() => {
    const sold = {};
    const today = istToday();
    for (const x of rows || []) {
      if (!live(x) || !payOf(x) || x.business_date >= today) continue;
      if (x.items?.length) for (const i of x.items) { if (i.product_id && i.quantity) sold[i.product_id] = (sold[i.product_id] || 0) + Number(i.quantity); }
      else if (x.product_id && x.quantity) sold[x.product_id] = (sold[x.product_id] || 0) + Number(x.quantity);
    }
    return rows ? Object.fromEntries(Object.entries(sold).map(([k, v]) => [k, v / 7])) : null;
  }, [rows]);
}
function stockView(p, rates) {
  const rate = rates?.[p.id] || 0;
  const days = rate > 0 ? Math.floor(p.quantity / rate) : null;
  const crit = p.quantity <= 0 || (days != null ? days <= 3 : p.is_low);
  const warn = !crit && (days != null ? days <= 6 : p.quantity <= p.low_threshold * 1.5);
  const pct = days != null ? Math.min(100, (days / 14) * 100) : Math.min(100, (p.quantity / Math.max(1, p.low_threshold * 3)) * 100);
  return { ...p, rate, days, crit, warn, pct };
}
const qtyFmt = (n) => +Number(n).toFixed(2);
/** A status group on Maal and Khata: dot, name, count, optional sum; the rows sit in one card below. */
/** One status group: a card whose heading carries the status colour, how many, and the group's total. Shared by Khata and Maal. */
function StatusGroup({ tone, label, count, extra, children }) {
  return (
    <Card as="section" className="mt-3 px-4 pt-4 pb-1">
      <h3 className="m-0 flex items-center gap-2 text-body font-semibold" style={{ color: tone?.ink || 'var(--color-sub)' }}>
        <span className="size-2 shrink-0 rounded-full" style={{ background: tone?.ring || 'var(--color-line-3)' }} aria-hidden="true" />
        {label}
        <span className="num grid h-6 min-w-6 place-items-center rounded-full bg-paper px-2 text-micro font-semibold text-sub">{count}</span>
        {extra && <span className="num ml-auto font-semibold text-ink">{extra}</span>}
      </h3>
      <Rows className="mt-1">{children}</Rows>
    </Card>
  );
}
// the lateness bar on the peach Khata card, in the status colours
const AGE_ON_RED = { new: 'var(--color-line-3)', amber: 'var(--color-st-amber)', red: 'var(--color-st-red)' };
// rows answer a press with a quiet tint, inset so the hairlines between them stay put
const ROW_PRESS = '-mx-2 rounded-xl px-2 transition-colors active:bg-paper';
/** Status lights shared by stock and udhaar: red = act now, amber = keep an eye, green = all good. The words say it too. */
const TONE = Object.fromEntries(['red', 'amber', 'green'].map((k) => [k, { ring: `var(--color-st-${k})`, ink: `var(--color-st-${k}-ink)`, tint: `var(--color-st-${k}-tint)` }]));
const stockTone = (i, L) => i.crit
  ? { ...TONE.red, label: i.quantity <= 0 ? L({ en: 'Out', hi: 'ख़त्म', hinglish: 'Khatam' }) : L({ en: 'Order now', hi: 'मँगाएँ', hinglish: 'Mangayein' }) }
  : i.warn
    ? { ...TONE.amber, label: L({ en: 'Low', hi: 'कम है', hinglish: 'Kam hai' }) }
    : { ...TONE.green, label: L({ en: 'Fine', hi: 'ठीक', hinglish: 'Theek' }) };

export function Stock({ app }) {
  const { t, L, data } = app;
  // the tab lives in the route, so tapping Maal in the nav always opens Items
  const tab = app.route.tab || 'items';
  const setTab = (v) => app.go('stock', { tab: v });
  // supplier bills and orders are for the shops that want them; switched on in Settings
  const suppliers = store.get('suppliers', false);
  const rates = useRates(app);
  const items = data.products.map((p) => stockView(p, rates)).sort((a, b) => (b.crit - a.crit) || (b.warn - a.warn) || ((a.days ?? 999) - (b.days ?? 999)));
  const soon = items.filter((i) => i.crit || i.warn);
  const crit = items.filter((i) => i.crit).length;
  return (
    <div className="animate-fade">
      <PageTitle>{t('stockTitle')}</PageTitle>
      {suppliers && <Segmented className="mt-3" value={tab} onChange={setTab} label={t('stockTitle')} options={[['items', L({ en: 'Items', hi: 'सामान', hinglish: 'Items' })], ['sup', L({ en: 'Suppliers', hi: 'सप्लायर', hinglish: 'Suppliers' })]]} />}
      {tab === 'items' || !suppliers ? (
        <>
          <section className="card-maal mx-4 mt-3.5 flex animate-in flex-col gap-4 rounded-[24px] p-5">
            <div className="flex flex-col gap-1">
              <h2 className="m-0 text-body font-semibold text-st-amber-ink">{L({ en: 'Stock', hi: 'माल', hinglish: 'Stock ka haal' })}</h2>
              <p className="m-0 text-title leading-tight font-semibold tracking-[-.02em] text-balance">{soon.length ? L({ en: `${soon.length} items will run out soon`, hi: `${soon.length} सामान जल्दी ख़त्म होंगे`, hinglish: `${soon.length} items jaldi khatam honge` }) : L({ en: 'Everything is stocked', hi: 'सब सामान भरा है', hinglish: 'Sab samaan bhara hai' })}</p>
              <span className="text-meta text-sub">{L({ en: 'Worked out from how fast they sell', hi: 'बिक्री की रफ़्तार से निकाला', hinglish: 'Bikri ki raftaar se nikala' })}</span>
            </div>
            {soon.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {crit > 0 && <span className="num flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1.5 text-meta font-semibold"><span className="size-2 rounded-full" style={{ background: TONE.red.ring }} aria-hidden="true" />{L({ en: `${crit} order now`, hi: `${crit} अभी मँगाएँ`, hinglish: `${crit} abhi mangayein` })}</span>}
                {soon.length - crit > 0 && <span className="num flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1.5 text-meta font-semibold"><span className="size-2 rounded-full" style={{ background: TONE.amber.ring }} aria-hidden="true" />{L({ en: `${soon.length - crit} running low`, hi: `${soon.length - crit} कम है`, hinglish: `${soon.length - crit} kam hai` })}</span>}
              </div>
            )}
            <div className="flex gap-2">
              {soon.length > 0 && <PrimaryButton className="h-[52px] flex-1 text-row" onClick={() => app.go('order')}>{L({ en: 'Order now', hi: 'ऑर्डर करें', hinglish: 'Order karein' })}<ArrowRight weight="bold" /></PrimaryButton>}
              {/* stock has its own mic: here every sentence is a count, never a sale */}
              <button type="button" className={cx('press flex h-[52px] items-center justify-center gap-2 rounded-full border-0 bg-white/75 text-row font-semibold text-ink', soon.length ? 'px-4' : 'flex-1')} onClick={() => app.onStockMic()} aria-label={L({ en: 'Count stock by voice', hi: 'बोलकर माल गिनें', hinglish: 'Bolkar stock ginein' })}>
                <Microphone weight="fill" />{L({ en: 'Count', hi: 'गिनें', hinglish: 'Ginein' })}
              </button>
            </div>
          </section>
          {items.length ? [
            ['crit', L({ en: 'Order now', hi: 'अभी मँगाएँ', hinglish: 'Abhi mangayein' }), items.filter((i) => i.crit)],
            ['warn', L({ en: 'Running low', hi: 'कम है', hinglish: 'Kam hai' }), items.filter((i) => i.warn)],
            ['fine', L({ en: 'Well stocked', hi: 'भरा है', hinglish: 'Bhara hai' }), items.filter((i) => !i.crit && !i.warn)],
          ].filter(([, , g]) => g.length).map(([key, label, group]) => (
            <StatusGroup key={key} tone={{ crit: TONE.red, warn: TONE.amber, fine: TONE.green }[key]} label={label} count={group.length}>
              {group.map((i, k) => {
                const tone = stockTone(i, L);
                const loud = key !== 'fine';
                const r = i.rate > 0 ? (i.rate < 10 ? +i.rate.toFixed(1) : Math.round(i.rate)) : null;
                // the right side answers "how long will it last?"; no sales yet means no guess
                const big = i.quantity <= 0 ? L({ en: 'Out', hi: 'ख़त्म', hinglish: 'Khatam' }) : i.days == null ? null : i.days < 1 ? L({ en: 'Today', hi: 'आज', hinglish: 'Aaj' }) : `${i.days} ${L({ en: i.days === 1 ? 'day' : 'days', hi: 'दिन', hinglish: 'din' })}`;
                const small = i.quantity <= 0 ? null : i.days == null ? null : i.days < 1 ? L({ en: 'runs out', hi: 'ख़त्म होगा', hinglish: 'khatam hoga' }) : L({ en: 'left', hi: 'चलेगा', hinglish: 'chalega' });
                return (
                  <button key={i.id} type="button" onClick={() => app.openSheet('product', { id: i.id, tone })} ref={i.id === app.screen.highlight ? (el) => el?.scrollIntoView({ block: 'center', behavior: 'smooth' }) : undefined}
                    className={cx(ROW, ROW_PRESS, i.id === app.screen.highlight && 'bg-lime-soft')} style={{ width: 'calc(100% + 1rem)' }}>
                    <Avatar name={name0(i.name)} size={40} ring={loud ? tone.ring : null} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
                      <span className="truncate text-row font-semibold">{name0(i.name)}</span>
                      <span className="truncate text-meta text-sub">{qtyFmt(i.quantity)} {i.unit} {L({ en: 'left', hi: 'बचा', hinglish: 'bacha' })}{r ? ` · ${L({ en: `sells ${r}/day`, hi: `रोज़ ${r} बिकता`, hinglish: `roz ${r} bikta`, ta: `தினம் ${r}` })}` : ''}</span>
                    </span>
                    {big ? (
                      <span className="flex shrink-0 flex-col items-end leading-tight">
                        <span className="num text-amount font-semibold">{big}</span>
                        {small && <span className={cx('text-meta', loud ? 'font-semibold' : 'text-sub')} style={loud ? { color: tone.ink } : undefined}>{small}</span>}
                      </span>
                    ) : <span className="shrink-0 text-meta text-sub">{L({ en: 'No sales yet', hi: 'अभी बिक्री नहीं', hinglish: 'Abhi bikri nahi' })}</span>}
                  </button>
                );
              })}
            </StatusGroup>
          )) : <Empty icon={<Package weight="duotone" />} title={L({ en: 'No items yet', hi: 'अभी कोई सामान नहीं', hinglish: 'Abhi koi samaan nahi' })} sub={L({ en: 'Say “Cheeni ke 20 kilo aaye” to add stock.', hi: 'बोलिए "चीनी के 20 किलो आए"', hinglish: 'Boliye "Cheeni ke 20 kilo aaye"' })} />}
          <button type="button" onClick={() => app.go('stockEdit')} className="mx-4 mt-2.5 flex h-[52px] w-[calc(100%-32px)] items-center justify-center gap-2 rounded-full border-[1.5px] border-dashed border-line-3 bg-transparent text-row font-semibold"><PencilSimple weight="bold" />{L({ en: 'Update stock', hi: 'माल अपडेट करें', hinglish: 'Maal update karein' })}</button>
        </>
      ) : <Suppliers app={app} />}
    </div>
  );
}

function Suppliers({ app }) {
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

// ------------------------------------------------------------------ Supplier

/** The top of a khata page, shared by customers and suppliers so both read the same way. */
function PersonHero({ name, meta, label, amount, owe, mine }) {
  return (
    <div className="flex flex-col items-center gap-1 pt-2.5 text-center">
      <Avatar name={name} size={72} className="text-title font-semibold" />
      <h1 className="m-0 mt-1.5 text-title font-semibold tracking-[-.02em]">{name}</h1>
      {meta && <span className="num text-meta text-sub">{meta}</span>}
      <span className="mt-3.5 text-meta font-semibold" style={{ color: owe ? (mine ? 'var(--color-sub)' : 'var(--color-udh-ink)') : 'var(--color-cash-ink)' }}>{label}</span>
      <span className="num text-[3.25rem] leading-none font-semibold tracking-[-.045em]" style={{ color: owe ? 'var(--color-ink)' : 'var(--color-cash-ink)' }}>{R(Math.abs(amount))}</span>
    </div>
  );
}
/** Details and, once nothing is owed either way, remove. Quiet, above the history so it never gets buried. */
function PersonTools({ app, onEdit, onRemove }) {
  const { L } = app;
  const b = 'press flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full border-0 bg-white text-meta font-semibold shadow-card';
  return (
    <div className="mx-4 mt-2.5 flex gap-2">
      <button type="button" onClick={onEdit} className={cx(b, 'text-ink')}><PencilSimple weight="duotone" />{L({ en: 'Edit details', hi: 'जानकारी बदलें', hinglish: 'Details badlein' })}</button>
      {onRemove && <button type="button" onClick={onRemove} className={cx(b, 'max-w-[40%] text-udh-ink')}><Trash weight="duotone" />{L({ en: 'Remove', hi: 'हटाएँ', hinglish: 'Hatayein' })}</button>}
    </div>
  );
}
const HisaabLabel = ({ app }) => <SectionLabel>{app.L({ en: 'History', hi: 'हिसाब', hinglish: 'Hisaab' })}</SectionLabel>;
const pill = 'press flex h-12 items-center justify-center gap-1.5 rounded-full border-0 text-body font-semibold';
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
const showPhoneNum = (p) => (p?.length === 12 ? `+91 ${p.slice(2, 7)} ${p.slice(7)}` : p || '');

// ------------------------------------------------------------------ Order list
export function OrderList({ app }) {
  const { t, L, data } = app;
  const rates = useRates(app);
  // what runs out soon, plus anything the shopkeeper adds to the same order
  const [extra, setExtra] = useState(() => (app.route.add ? [app.route.add] : []));
  const all = data.products.map((p) => stockView(p, rates));
  const items = all.filter((i) => i.crit || i.warn || extra.includes(i.id));
  // something the shop has never stocked goes on the order by name only; it joins stock when it arrives
  const [fresh, setFresh] = useState([]);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('packet');
  const typed = name.trim().toLowerCase();
  const [writing, setWriting] = useState(false);
  const [find, setFind] = useState('');
  // runs out within two weeks: offered inside the order, one tap to take
  const soon = all.filter((i) => !items.includes(i) && i.days != null && i.days <= 14).sort((a, b) => a.days - b.days);
  // the rest, soonest-to-run-out first; items with no sales yet go last, by name
  const rest = all.filter((i) => !items.includes(i) && !soon.includes(i))
    .sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity) || name0(a.name).localeCompare(name0(b.name)));
  const addFresh = () => {
    if (typed.length < 2) return;
    // a name the shelf already has joins as that item, so the order keeps its real unit
    const shelf = all.find((i) => name0(i.name).toLowerCase() === typed);
    if (shelf) setExtra((s) => (s.includes(shelf.id) ? s : [...s, shelf.id]));
    else setFresh((s) => [...s, { id: rid(), name: name.trim().replace(/^\p{Ll}/u, (c) => c.toUpperCase()), unit, qty: 1 }]);
    setName(''); setWriting(false);
  };
  const bumpFresh = (f, d) => { setFresh((s) => s.map((x) => (x.id === f.id ? { ...x, qty: Math.max(0, x.qty + d) } : x)).filter((x) => x.qty > 0)); };
  // low now: top up to a week. Not low yet (picked from the rest): a week of sales on top.
  const need = (i) => Math.max(1, Math.ceil(i.rate > 0 ? (i.crit || i.warn ? i.rate * 7 - i.quantity : i.rate * 7) : i.low_threshold * 3 - i.quantity));
  const [qty, setQty] = useState({});
  const q = (i) => qty[i.id] ?? need(i);
  const step = (i) => (need(i) >= 20 ? 5 : 1);
  const bump = (i, d) => { setQty((s) => ({ ...s, [i.id]: Math.max(0, q(i) + d) })); };
  // buying rate per unit, like a sale's rate: remembered per item so the next order starts from the last price
  const [rateMap, setRateMap] = useState({});
  const rateOf = (id) => rateMap[id] ?? String(store.get(`buyRate.${id}`, '') || '');
  const setRateOf = (id, v, keep) => { setRateMap((m) => ({ ...m, [id]: v })); if (keep) store.set(`buyRate.${id}`, Number(v) > 0 ? Number(v) : ''); };
  const lineOf = (id, n) => { const r = Number(rateOf(id)); return r > 0 && n > 0 ? Math.round(r * n * 100) : 0; };
  const lines = [...items.filter((i) => q(i) > 0).map((i) => ({ id: i.id, name: name0(i.name), n: q(i), unit: i.unit })), ...fresh.map((f) => ({ id: f.id, name: f.name, n: f.qty, unit: f.unit }))];
  const total = lines.reduce((a, x) => a + lineOf(x.id, x.n), 0);
  const text = [`${store.get('orderHead', '') || app.shop || t('myShop')} — ${L({ en: 'order', hi: 'ऑर्डर', hinglish: 'order' })} ${shortDate(istToday(), 'long')}`,
    ...lines.map((x) => `• ${x.name}: ${x.n} ${x.unit}${lineOf(x.id, x.n) ? ` × ${inr(Number(rateOf(x.id)) * 100)} = ${inr(lineOf(x.id, x.n))}` : ''}`),
    ...(total ? [`${L({ en: 'Total', hi: 'कुल', hinglish: 'Kul' })}: ${inr(total)}`] : [])].join('\n');
  const any = items.length + fresh.length > 0;
  // opened from a supplier's page: the list goes straight to them
  const [to, setTo] = useState(null);
  useEffect(() => { if (app.route.supplier) api('/api/suppliers/' + app.route.supplier).then(setTo).catch(() => {}); }, [app.route.supplier]); // eslint-disable-line react-hooks/exhaustive-deps
  const sendTo = () => {
    app.whatsapp(to.phone, text);
    store.set('orderedOn', istToday());
    api(`/api/suppliers/${to.id}/entries`, { method: 'POST', body: { request_id: rid(), kind: 'order', text } })
      .catch(() => app.showToast(L({ en: 'Sent, but not saved in history', hi: 'भेजा, पर हिसाब में नहीं जुड़ा', hinglish: 'Bheja, par hisaab mein nahi juda' }), true));
    app.showToast(L({ en: `Order sent to ${to.name}`, hi: `${to.name} को ऑर्डर भेजा`, hinglish: `${to.name} ko order bheja` }));
    app.go('supplier', { id: to.id, ask: 'order', amount: total });
  };
  const shown = find.trim() ? rest.filter((i) => i.name.toLowerCase().includes(find.trim().toLowerCase())) : rest;
  return (
    <div className="flex min-h-[calc(100dvh-24px)] animate-in flex-col">
      <TopBar title={L({ en: 'What to order', hi: 'क्या मँगाना है', hinglish: 'Kya mangana hai' })} onBack={() => (app.route.supplier ? app.go('supplier', { id: app.route.supplier }) : app.go('stock'))} back={t('close')} />
      <div className="flex flex-col gap-1 px-6 pt-3">
        <span className="text-body text-sub">{L({ en: 'These amounts come from your sales. Change any of them.', hi: 'ये मात्रा आपकी बिक्री से है। कोई भी बदलिए।', hinglish: 'Yeh matra aapki bikri se hai. Koi bhi badaliye.' })}</span>
      </div>
      {/* 1. what goes on this order */}
      <h3 className="m-0 mt-5 px-6 text-body font-semibold text-sub">{L({ en: `In this order · ${items.length + fresh.length}`, hi: `इस ऑर्डर में · ${items.length + fresh.length}`, hinglish: `Is order mein · ${items.length + fresh.length}` })}</h3>
      {any || soon.length ? (
        <Card className="mt-2 px-4 py-1.5">
          <Rows>
            {items.map((i) => (
              <div key={i.id} className="flex flex-col gap-2 py-3">
                <div className="flex items-center gap-2.5">
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-row font-semibold">{name0(i.name)}</span>
                  <span className="text-meta font-semibold" style={{ color: i.crit || i.warn ? stockTone(i, L).ink : 'var(--color-sub)' }}>{i.quantity <= 0 ? L({ en: 'Out of stock', hi: 'ख़त्म', hinglish: 'Khatam' }) : `${qtyFmt(i.quantity)} ${i.unit} ${L({ en: 'left', hi: 'बचा', hinglish: 'bacha' })}`}</span>
                </span>
                <Stepper value={`${q(i)} ${i.unit}`} minW={84} onDec={() => bump(i, -step(i))} onInc={() => bump(i, step(i))} labelDec={L({ en: 'Less', hi: 'कम', hinglish: 'Kam' })} labelInc={L({ en: 'More', hi: 'ज़्यादा', hinglish: 'Zyada' })} />
                </div>
                <RateLine app={app} unit={i.unit} rate={rateOf(i.id)} total={lineOf(i.id, q(i))} onChange={(v) => setRateOf(i.id, v, true)} />
              </div>
            ))}
            {fresh.map((f) => (
              <div key={f.id} className="flex flex-col gap-2 py-3">
                <div className="flex items-center gap-2.5">
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-row font-semibold">{f.name}</span>
                  <span className="text-meta font-semibold text-lime-ink">{L({ en: 'New item', hi: 'नया सामान', hinglish: 'Naya samaan' })}</span>
                </span>
                <Stepper value={`${f.qty} ${f.unit}`} minW={84} onDec={() => bumpFresh(f, -1)} onInc={() => bumpFresh(f, 1)} labelDec={L({ en: 'Less', hi: 'कम', hinglish: 'Kam' })} labelInc={L({ en: 'More', hi: 'ज़्यादा', hinglish: 'Zyada' })} />
                </div>
                <RateLine app={app} unit={f.unit} rate={rateOf(f.id)} total={lineOf(f.id, f.qty)} onChange={(v) => setRateOf(f.id, v, false)} />
              </div>
            ))}
          </Rows>
          {total > 0 && (
            <div className="-mx-4 flex items-baseline justify-between border-t border-line-2 px-4 pt-2.5 pb-1.5">
              <span className="text-body font-semibold">{L({ en: 'Order total', hi: 'ऑर्डर का कुल', hinglish: 'Order ka kul' })}</span>
              <span className="num text-title font-semibold">{inr(total)}</span>
            </div>
          )}
          {soon.length > 0 && (
            // not urgent yet, but will be before the next order: offered, not added
            <div className={cx('pb-1.5', any && '-mx-4 mt-1.5 border-t border-dashed border-line-3 px-4 pt-2.5')}>
              <h4 className="m-0 pt-1 text-meta font-semibold text-sub">{L({ en: 'Running out soon', hi: 'जल्दी ख़त्म होगा', hinglish: 'Jaldi khatam hoga' })}</h4>
              {soon.map((i) => (
                <div key={i.id} className="flex min-h-[52px] items-center gap-2.5 py-1.5">
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="truncate text-row font-semibold">{name0(i.name)}</span>
                    <span className="text-meta text-sub">{i.quantity <= 0 ? L({ en: 'Out of stock', hi: 'ख़त्म', hinglish: 'Khatam' }) : `${qtyFmt(i.quantity)} ${i.unit} ${L({ en: 'left', hi: 'बचा', hinglish: 'bacha' })}`}</span>
                  </span>
                  <button type="button" onClick={() => setExtra((s) => [...s, i.id])} aria-label={L({ en: `Add ${name0(i.name)}, ${need(i)} ${i.unit}`, hi: `${name0(i.name)} जोड़ें, ${need(i)} ${i.unit}`, hinglish: `${name0(i.name)} jodein, ${need(i)} ${i.unit}` })}
                    className="press flex h-10 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-dashed border-line-3 bg-transparent px-3.5 text-body font-semibold text-forest">
                    <Plus weight="bold" /><span className="num">{need(i)} {i.unit}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : <Empty icon={<Check weight="bold" />} title={L({ en: 'Nothing to order', hi: 'कुछ मँगाना नहीं', hinglish: 'Kuch mangana nahi' })} />}

      {/* 2. the rest of the shelf, quieter: no card, just a list to pick from */}
      <div className="mt-7 flex items-center justify-between gap-3 px-6">
        <h3 className="m-0 text-meta font-semibold text-sub">{L({ en: 'Add more', hi: 'और जोड़ें', hinglish: 'Aur jodein' })}</h3>
        {!writing && (
          <button type="button" onClick={() => setWriting(true)} className="press flex h-11 items-center gap-1.5 rounded-full border-0 bg-white px-3.5 text-meta font-semibold text-forest shadow-card">
            <PencilSimple weight="bold" />{L({ en: 'New item', hi: 'नया सामान', hinglish: 'Naya samaan' })}
          </button>
        )}
      </div>
      {writing && (
        <form className="mx-4 mt-2.5 flex flex-col gap-2 rounded-[20px] bg-white p-3 shadow-card" onSubmit={(e) => { e.preventDefault(); addFresh(); }}>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={L({ en: 'Item name, e.g. Surf Excel', hi: 'सामान का नाम, जैसे सर्फ़ एक्सेल', hinglish: 'Samaan ka naam, jaise Surf Excel' })}
            aria-label={L({ en: 'Item name', hi: 'सामान का नाम', hinglish: 'Samaan ka naam' })} className="h-11 rounded-full border-0 bg-paper px-4 text-row outline-none focus-visible:outline-2 focus-visible:outline-forest" />
          <div className="flex items-center gap-2">
            <select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label={L({ en: 'Unit', hi: 'इकाई', hinglish: 'Unit' })} className="h-11 flex-1 rounded-full border-0 bg-paper px-4 text-body font-semibold">
              {UNIT_LIST.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
            <button type="button" aria-label={L({ en: 'Cancel', hi: 'रद्द करें', hinglish: 'Rehne dein' })} onClick={() => { setWriting(false); setName(''); }} className="grid size-11 shrink-0 place-items-center rounded-full border-0 bg-paper text-sub"><X weight="bold" /></button>
            <button type="submit" disabled={typed.length < 2} className="press flex h-11 shrink-0 items-center gap-1 rounded-full border-0 bg-forest px-5 text-body font-semibold text-white disabled:opacity-40"><Plus weight="bold" />{L({ en: 'Add', hi: 'जोड़ें', hinglish: 'Jodein' })}</button>
          </div>
        </form>
      )}
      {/* filter the shelf by name */}
      {rest.length > 0 && (
        <Field className="mt-2.5" icon={<MagnifyingGlass weight="bold" />} value={find} onChange={(e) => setFind(e.target.value)} placeholder={L({ en: 'Find an item', hi: 'सामान ढूँढें', hinglish: 'Samaan dhoondhein' })} aria-label={L({ en: 'Find an item', hi: 'सामान ढूँढें', hinglish: 'Samaan dhoondhein' })} type="search" />
      )}
      {shown.length > 0 && (
        <div className="mx-4 mt-2 rounded-[20px] border border-line-2 px-4 py-1">
          <Rows>
            {shown.map((i) => (
              <button key={i.id} type="button" onClick={() => setExtra((s) => [...s, i.id])} aria-label={L({ en: `Add ${name0(i.name)}`, hi: `${name0(i.name)} जोड़ें`, hinglish: `${name0(i.name)} jodein` })} className="flex min-h-[52px] w-full items-center gap-3 border-0 bg-transparent py-2 text-left">
                <span className="flex min-w-0 flex-1 items-baseline gap-2"><span className="truncate text-row font-semibold">{name0(i.name)}</span><span className="shrink-0 text-meta text-sub">{qtyFmt(i.quantity)} {i.unit}</span></span>
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-lime-soft text-forest"><Plus weight="bold" /></span>
              </button>
            ))}
          </Rows>
        </div>
      )}
      {any && (
        // one way out: pick a supplier (or add one's WhatsApp number) and the list goes there
        <div className="sticky bottom-0 z-[5] mt-auto grid grid-cols-[58px_1fr] gap-2.5 bg-[linear-gradient(180deg,rgba(243,244,240,0),#F3F4F0_30%)] px-4 pt-6 pb-[max(22px,env(safe-area-inset-bottom))]">
          <button type="button" aria-label={L({ en: 'Share list', hi: 'सूची भेजें', hinglish: 'List bhejein' })} onClick={() => app.share(text)} className="grid h-[58px] place-items-center rounded-full border-0 bg-white text-[1.375rem] shadow-card"><ShareNetwork weight="duotone" /></button>
          <PrimaryButton className="h-[58px]" onClick={() => (to ? sendTo() : app.openSheet('orderTo', { text, amount: total }))}><WhatsappLogo weight="fill" /><span className="truncate">{to ? L({ en: `Send to ${to.name}`, hi: `${to.name} को भेजें`, hinglish: `${to.name} ko bhejein` }) : L({ en: 'Order now', hi: 'ऑर्डर करें', hinglish: 'Order karein' })}</span></PrimaryButton>
        </div>
      )}
    </div>
  );
}

/** Rate per unit under an order row, typed like a sale's rate; shows the line amount once filled. */
function RateLine({ app, unit, rate, total, onChange }) {
  const { L } = app;
  return (
    <div className="flex items-center gap-2 text-meta">
      <label className="flex h-11 items-center gap-1 rounded-full bg-paper px-3 focus-within:outline-2 focus-within:outline-forest">
        <span className="font-semibold text-sub">₹</span>
        <input value={rate} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" placeholder={L({ en: 'rate', hi: 'रेट', hinglish: 'rate' })}
          aria-label={L({ en: `Rate per ${unit}`, hi: `प्रति ${unit} रेट`, hinglish: `Rate per ${unit}` })} className="num w-14 border-0 bg-transparent p-0 font-semibold outline-none" />
        <span className="text-sub">/{unit}</span>
      </label>
      {total > 0 && <span className="num ml-auto font-semibold">= {inr(total)}</span>}
    </div>
  );
}

// ------------------------------------------------------------------ Stock update
/**
 * Every item with its count, like the bill on a sale: step or type the number that is on the
 * shelf now, add an item the list does not have, then save once. Voice works here too.
 */
export function StockEdit({ app }) {
  const { L, data } = app;
  const [qty, setQty] = useState({}); // id -> the number typed (kept as text while typing)
  const [adds, setAdds] = useState([]);
  const [busy, setBusy] = useState(false);
  const items = [...data.products].sort((a, b) => name0(a.name).localeCompare(name0(b.name)));
  const rates = useRates(app);
  const now = (p) => qtyFmt(p.quantity);
  const val = (p) => qty[p.id] ?? String(now(p));
  const step = (p) => (UNITS[p.unit]?.step ?? 1) * (p.quantity >= 50 ? 5 : 1);
  const bump = (p, d) => setQty((s) => ({ ...s, [p.id]: String(Math.max(0, +((Number(val(p)) || 0) + d).toFixed(2))) }));
  const ok = (v) => v !== '' && v != null && Number.isFinite(Number(v)) && Number(v) >= 0;
  const changed = items.filter((p) => ok(qty[p.id]) && Number(qty[p.id]) !== now(p));
  const fresh = adds.filter((a) => a.name.trim().length >= 2 && ok(a.qty));
  const n = changed.length + fresh.length;
  const setAdd = (k, f) => setAdds((s) => s.map((a) => (a.key === k ? { ...a, ...f } : a)));
  async function save() {
    if (!n || busy) return;
    setBusy(true);
    try {
      // a count is what is on the shelf now, so every change is a "set"
      for (const p of changed) await api('/api/stock', { method: 'POST', body: { request_id: rid(), product_id: p.id, kind: 'set', quantity: Number(qty[p.id]) } });
      for (const a of fresh) await api('/api/stock', { method: 'POST', body: { request_id: rid(), new_product_name: a.name.trim(), unit: a.unit, kind: 'set', quantity: Number(a.qty) } });
      await app.refresh();
      app.showToast(L({ en: `${n} ${n === 1 ? 'item' : 'items'} updated`, hi: `${n} सामान अपडेट हुए`, hinglish: `${n} samaan update hue` }));
      app.go('stock');
    } catch (e) { await app.refresh(); app.showToast(e.message, true); setBusy(false); }
  }
  const box = 'num h-10 w-[56px] rounded-full border-0 bg-transparent text-center text-row font-semibold outline-none focus-visible:bg-white focus-visible:outline-2 focus-visible:outline-forest';
  return (
    <div className="flex min-h-[calc(100dvh-24px)] animate-in flex-col">
      <TopBar title={L({ en: 'Update stock', hi: 'माल अपडेट करें', hinglish: 'Maal update karein' })} onBack={() => app.go('stock')} back={L({ en: 'Back', hi: 'वापस', hinglish: 'Wapas' })} />
      <p className="m-0 px-6 pt-3 text-body text-sub">{L({ en: 'Set what is on the shelf now, or say it', hi: 'शेल्फ़ पर अभी जितना है, वो लिखिए या बोलिए', hinglish: 'Shelf par abhi jitna hai, woh likhiye ya boliye' })}</p>
      <Card className="mt-3 px-4">
        <Rows>
          {items.map((p) => {
            const moved = changed.includes(p);
            return (
              <div key={p.id} className={cx('-mx-4 flex min-h-[64px] items-center gap-2 px-4 py-2.5 transition-colors', moved && 'bg-lime-soft')}>
                <button type="button" onClick={() => app.openSheet('product', p.id)} className="flex min-w-0 flex-1 flex-col border-0 bg-transparent p-0 text-left leading-tight">
                  <span className="truncate text-row font-semibold">{name0(p.name)}</span>
                  <span className={cx('text-meta', moved ? 'font-semibold text-lime-ink' : 'text-sub')}>
                    {moved ? L({ en: `was ${now(p)} ${p.unit}`, hi: `पहले ${now(p)} ${p.unit}`, hinglish: `pehle ${now(p)} ${p.unit}` })
                      : p.uncounted ? L({ en: 'Not counted', hi: 'गिना नहीं', hinglish: 'Gina nahi' })
                      : (() => { const v = stockView(p, rates); const tone = stockTone(v, L); return v.crit || v.warn ? <>{p.unit} · <b style={{ color: tone.ink }}>{tone.label}</b></> : p.unit; })()}
                  </span>
                </button>
                {/* one pill like the sale bill's stepper: white minus, the number, forest plus */}
                <div className="flex h-[46px] shrink-0 items-center gap-0.5 rounded-full bg-paper px-[3px]">
                  <button type="button" aria-label={L({ en: `Less ${name0(p.name)}`, hi: `${name0(p.name)} कम`, hinglish: `${name0(p.name)} kam` })} onClick={() => bump(p, -step(p))} className="press grid size-10 place-items-center rounded-full border-0 bg-white"><Minus weight="bold" /></button>
                  <input value={val(p)} onChange={(e) => setQty((s) => ({ ...s, [p.id]: e.target.value.replace(/[^\d.]/g, '') }))} onFocus={(e) => e.target.select()} inputMode="decimal"
                    aria-label={L({ en: `${name0(p.name)} on the shelf, ${p.unit}`, hi: `${name0(p.name)} शेल्फ़ पर, ${p.unit}`, hinglish: `${name0(p.name)} shelf par, ${p.unit}` })} className={box} />
                  <button type="button" aria-label={L({ en: `More ${name0(p.name)}`, hi: `${name0(p.name)} ज़्यादा`, hinglish: `${name0(p.name)} zyada` })} onClick={() => bump(p, step(p))} className="press grid size-10 place-items-center rounded-full border-0 bg-forest text-white"><Plus weight="bold" /></button>
                </div>
              </div>
            );
          })}
          {adds.map((a) => (
            <div key={a.key} className="flex flex-col gap-2 py-3">
              <input autoFocus value={a.name} onChange={(e) => setAdd(a.key, { name: e.target.value })} placeholder={L({ en: 'Item name', hi: 'सामान का नाम', hinglish: 'Samaan ka naam' })}
                aria-label={L({ en: 'Item name', hi: 'सामान का नाम', hinglish: 'Samaan ka naam' })} className="h-11 rounded-full border-0 bg-paper px-4 text-row outline-none focus-visible:outline-2 focus-visible:outline-forest" />
              <div className="flex items-center gap-2">
                <select value={a.unit} onChange={(e) => setAdd(a.key, { unit: e.target.value })} aria-label={L({ en: 'Unit', hi: 'इकाई', hinglish: 'Unit' })} className="h-10 flex-1 rounded-full border-0 bg-paper px-4 text-body font-semibold">
                  {UNIT_LIST.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
                <input value={a.qty} onChange={(e) => setAdd(a.key, { qty: e.target.value.replace(/[^\d.]/g, '') })} inputMode="decimal" placeholder="0" aria-label={L({ en: 'How many', hi: 'कितना', hinglish: 'Kitna' })} className={box} />
                <button type="button" aria-label={L({ en: 'Remove', hi: 'हटाएँ', hinglish: 'Hatayein' })} onClick={() => setAdds((s) => s.filter((x) => x.key !== a.key))} className="grid size-10 place-items-center rounded-full border-0 bg-paper text-sub"><X weight="bold" /></button>
              </div>
            </div>
          ))}
        </Rows>
        <button type="button" onClick={() => setAdds((s) => [...s, { key: rid(), name: '', unit: 'packet', qty: '' }])} className="flex h-[52px] w-full items-center gap-2 border-0 border-t border-line bg-transparent text-row font-semibold text-forest">
          <Plus weight="bold" />{L({ en: 'New item', hi: 'नया सामान', hinglish: 'Naya samaan' })}
        </button>
      </Card>
      {/* the same footer as the sale bill: save on the left, the mic in thumb reach on the right */}
      <div className="sticky bottom-[max(16px,env(safe-area-inset-bottom))] z-[5] mx-4 mt-auto flex gap-2.5 pt-6">
        <PrimaryButton className="h-[58px] flex-1" disabled={!n || busy} onClick={save}><Check weight="bold" />{n ? L({ en: `Save ${n}`, hi: `${n} सेव करें`, hinglish: `${n} save karein` }) : L({ en: 'Save', hi: 'सेव करें', hinglish: 'Save karein' })}</PrimaryButton>
        <button type="button" onClick={() => app.onStockMic()} aria-label={L({ en: 'Say the stock', hi: 'माल बोलिए', hinglish: 'Maal boliye' })} className="mic-ball press grid size-[60px] shrink-0 place-items-center rounded-full border-0 text-[1.375rem] text-forest"><Microphone weight="fill" /></button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Stats
// Recharts is big: it downloads only when the Hisaab tab first opens
const SalesChart = lazy(() => import('./SalesChart.jsx'));
const WEEKDAY = {
  hinglish: ['Ravivar', 'Somvar', 'Mangalvar', 'Budhvar', 'Guruvar', 'Shukravar', 'Shanivar'],
  hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ta: ['ஞாயிறு', 'திங்கள்', 'செவ்வாய்', 'புதன்', 'வியாழன்', 'வெள்ளி', 'சனி'],
};
const dayName = (L, ymd) => L(Object.fromEntries(Object.entries(WEEKDAY).map(([k, v]) => [k, v[new Date(`${ymd}T12:00:00Z`).getUTCDay()]])));
const hourLabel = (h) => (h % 24 === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? `${h}a` : `${h - 12}p`);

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

// ------------------------------------------------------------------ Close the day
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
      await app.post('/api/closes', { request_id: rid(), business_date: istToday(), opening_paise: opening * 100, expected_paise: expected, counted_paise: counted, upi_paise: upi });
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

/** The saved cash count that closed a day, or null. */
export const closeOf = (app, d) => (app.data.snapshot?.closes || []).find((c) => c.business_date === d) || null;

/** Close the day: how many days in a row were closed. */
function streak(app) {
  const days = new Set((app.data.snapshot?.closes || []).map((c) => c.business_date));
  let d = days.has(istToday()) ? istToday() : addDays(istToday(), -1); let n = 0;
  while (days.has(d)) { n += 1; d = addDays(d, -1); }
  return n;
}

export function DayClosed({ app }) {
  const { t, L, data } = app;
  const s = data.snapshot.today;
  const split = splitOf(data.todayTx);
  const saved = closeOf(app, istToday());
  const rec = saved && { diff: saved.counted_paise - saved.expected_paise };
  const n = streak(app);
  const date = new Date().toLocaleDateString(app.lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
  const diffTxt = !rec ? '—' : rec.diff === 0 ? L({ en: 'None', hi: 'कोई नहीं', hinglish: 'Koi nahi' }) : `${rec.diff < 0 ? '−' : '+'}${R(Math.abs(rec.diff))}`;
  const summary = [`${app.shop || t('myShop')} · ${date}`, `${t('todaysSales')}: ${R(s.total_sales)}`, ...['cash', 'upi', 'udhaar'].map((k) => `${L(PM[k].l)}: ${R(split[k])}`), rec && `${L({ en: 'Cash difference', hi: 'कैश का अंतर', hinglish: 'Cash ka antar' })}: ${diffTxt}`, '— Munshi'].filter(Boolean).join('\n');
  return (
    <div className="night fixed inset-0 z-30 mx-auto flex max-w-[480px] animate-fade flex-col items-center overflow-y-auto pb-28">
      <div className="mt-[max(90px,12dvh)]"><CheckBurst bg="var(--color-lime)" ink="var(--color-forest)" size={104} glow="0 0 70px rgba(197,242,122,.45)" /></div>
      <h1 className="m-0 mt-6 text-[1.875rem] font-semibold tracking-[-.03em] [animation-delay:.3s]">{t('dayClosed')}</h1>
      <span className="text-row text-white/72 [animation-delay:.36s]">{date}</span>
      <dl className="m-0 mx-5 mt-6 flex flex-col gap-3 self-stretch rounded-[20px] bg-white/7 px-5 py-5 shadow-[inset_0_0_0_1px_rgba(255,255,255,.1)] [animation-delay:.44s]">
        <div className="flex items-baseline justify-between"><dt className="text-white/72">{L({ en: 'Total sales', hi: 'कुल बिक्री', hinglish: 'Kul bikri' })}</dt><dd className="num m-0 text-[1.75rem] font-semibold tracking-[-.03em]">{R(s.total_sales)}</dd></div>
        {['cash', 'upi', 'udhaar'].map((k) => (
          <div key={k} className="flex justify-between text-body"><dt className="flex items-center gap-2 text-white/72"><span className="size-2 rounded-full" style={{ background: PM[k].dot }} />{L(PM[k].l)}</dt><dd className="num m-0 font-semibold">{R(split[k])}</dd></div>
        ))}
        <div className="h-px bg-white/12" />
        <div className="flex justify-between text-body"><dt className="text-white/72">{L({ en: 'Cash difference', hi: 'कैश का अंतर', hinglish: 'Cash ka antar' })}</dt><dd className="num m-0 font-semibold" style={{ color: rec && rec.diff !== 0 ? 'var(--color-udh-dot)' : 'var(--color-lime)' }}>{diffTxt}</dd></div>
      </dl>
      {n > 0 && <span className="mt-[18px] flex h-9 items-center gap-1.5 rounded-full bg-lime/14 px-3.5 text-meta font-semibold text-lime [animation-delay:.52s]"><Fire weight="fill" />{n > 1 ? L({ en: `${n} days in a row, books closed on time`, hi: `लगातार ${n} दिन, हिसाब समय पर बंद`, hinglish: `Lagataar ${n} din, hisaab time par band` }) : L({ en: 'First day closed', hi: 'पहला दिन बंद', hinglish: 'Pehla din band' })}</span>}
      <div className="fixed inset-x-0 bottom-[max(22px,env(safe-area-inset-bottom))] mx-auto grid max-w-[480px] grid-cols-[58px_1fr] gap-2.5 px-4">
        <button type="button" aria-label={t('shareWA')} onClick={() => app.share(summary)} className="grid h-[58px] place-items-center rounded-full border-0 bg-white/10 text-[1.375rem] text-white"><ShareNetwork weight="duotone" /></button>
        <PrimaryButton tone="lime" className="h-[58px]" onClick={() => app.go('home')}>{t('done')}</PrimaryButton>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Settings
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
      </Rows></Card>

      <SectionLabel>{t('yourData')}</SectionLabel>
      <Card className="py-0.5"><Rows>
        <Row icon={ShieldCheck} title={t('trust')} sub={t('dataS')} />
        <Row icon={DownloadSimple} title={t('exportBook')} sub={L({ en: 'Excel file: summary, all entries, khata, expenses', hi: 'Excel फ़ाइल: सारांश, सब एंट्री, खाता, खर्चा', hinglish: 'Excel file: saransh, sab entry, khata, kharcha' })} onClick={exportXlsx} />
        <Row icon={Truck} title={L({ en: 'Include supplier accounts', hi: 'सप्लायर का हिसाब भी', hinglish: 'Supplier ka hisaab bhi' })} sub={L({ en: 'Adds supplier and stock-bought tabs', hi: 'सप्लायर और माल ख़रीद के टैब जुड़ेंगे', hinglish: 'Supplier aur maal kharid ke tab judenge' })} right={<Switch checked={withSup} onChange={(v) => { setWithSup(v); store.set('exportSuppliers', v); }} label={L({ en: 'Include supplier accounts', hi: 'सप्लायर का हिसाब भी', hinglish: 'Supplier ka hisaab bhi' })} />} />
        {config?.allow_reset && <Row icon={Database} title={L({ en: 'Demo data', hi: 'डेमो डेटा', hinglish: 'Demo data' })}
          sub={demoBusy ? L({ en: 'Working…', hi: 'हो रहा है…', hinglish: 'Ho raha hai…' }) : demoOn ? L({ en: 'A sample shop with six weeks of entries', hi: 'छह हफ़्ते की एंट्री वाली नमूना दुकान', hinglish: 'Chhe hafte ki entries wali sample dukaan' }) : L({ en: 'Off: only your own entries', hi: 'बंद: सिर्फ़ आपकी एंट्री', hinglish: 'Band: sirf aapki entries' })}
          right={<Switch checked={demoOn} onChange={(v) => !demoBusy && switchDemo(v)} label={L({ en: 'Demo data', hi: 'डेमो डेटा', hinglish: 'Demo data' })} />} />}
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
