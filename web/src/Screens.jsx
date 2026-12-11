// Every full screen of the app. Layout and look follow the Munshi v4 Claude Design handoff.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  TrendUp, TrendDown, ArrowUpRight, Handshake, Package, Calculator, CaretRight, MagnifyingGlass, Receipt, Plus, Phone, BellRinging,
  WarningCircle, ArrowRight, Truck, ShareNetwork, Check, Lightbulb, Fire, PencilSimple, Tag, UsersThree, DeviceMobile, Translate, HandTap, StopCircle,
  SpeakerHigh, TextAa, ShieldCheck, DownloadSimple, Flask, Broadcast, ArrowCounterClockwise, Microphone, Coins, UserPlus, Scan, QrCode,
} from '@phosphor-icons/react';
import { TYPE, CATEGORY, LANGS, SPEECH, tr } from './i18n.js';
import { isVpa, payPageUrl } from './upi.js';
import { api, inr, rid, istToday, addDays, shortDate, timeOf, store, itemsLine, deviceName, billNo, buzz } from './lib.js';
import {
  PM, KIND, kindOf, payOf, live, R, digits, cx, Logo, Card, Rows, CircleButton, TopBar, PageTitle, SectionLabel, BigMoney, PrimaryButton, Pill,
  Segmented, Stepper, Switch, Avatar, Plate, Field, Empty, CheckBurst, useCountUp, sparkPath, initials,
} from './ui.jsx';

const hourIST = (iso) => Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(iso ? new Date(iso) : new Date()));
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
export function EntryRow({ x, app, showDate = false }) {
  const { L } = app;
  const k = kindOf(x);
  const m = KIND[k];
  const struck = k === 'rev';
  const title = x.items?.length ? itemsLine(x.items) : x.customer_name || x.supplier || (x.type === 'expense' ? L(CATEGORY[x.category] || CATEGORY.other) : L(TYPE[x.type]));
  const meta = [showDate ? shortDate(x.business_date) : timeOf(x.created_at), struck ? L(KIND.rev.l) : L(m.l), x.items?.length ? x.customer_name || x.supplier : null].filter(Boolean).join(' · ');
  return (
    <button type="button" onClick={() => app.openSheet('txn', x)} className="flex w-full items-center gap-3 border-0 bg-transparent py-3 text-left">
      <Plate k={k} />
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className={cx('truncate text-[0.9375rem] font-semibold', struck && 'text-sub line-through')}>{title}</span>
        <span className="truncate text-[0.875rem] text-sub">{meta}</span>
      </span>
      <span className={cx('num text-[1rem] font-bold whitespace-nowrap', struck && 'line-through')} style={{ color: m.amt }}>{struck ? '' : `${m.sign} `}{inr(x.amount_paise)}</span>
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
  const y = data.snapshot.yesterday;
  const split = splitOf(data.todayTx);
  const total = useCountUp(Math.round(s.total_sales / 100), 1300);
  const delta = y?.total_sales > 0 && s.total_sales > 0 ? Math.round(((s.total_sales - y.total_sales) / y.total_sales) * 100) : null;
  const owe = data.customers.filter((c) => c.balance_paise > 0);
  const collect = owe.reduce((a, c) => a + c.balance_paise, 0);
  const rates = useRates(app);
  // Same rule as the Stock tab, so both screens agree on what is running low.
  const low = data.products.map((p) => stockView(p, rates)).filter((i) => i.crit || i.warn).sort((a, b) => (b.crit - a.crit) || ((a.days ?? 999) - (b.days ?? 999)));
  const h = hourIST();
  const greeting = t(h < 12 ? 'goodMorning' : h < 17 ? 'goodAfternoon' : 'goodEvening');
  const closedToday = store.get('closedDays', []).includes(istToday());

  // Sales so far, hour by hour from 8 am: the line only ever climbs.
  const spark = useMemo(() => {
    const end = Math.max(9, Math.min(22, h + 1));
    const buckets = Array.from({ length: end - 8 + 1 }, () => 0);
    for (const x of data.todayTx) if (live(x) && payOf(x)) buckets[Math.min(buckets.length - 1, Math.max(0, hourIST(x.created_at) - 8))] += x.amount_paise;
    let run = 0;
    return sparkPath(buckets.map((v) => (run += v)), 300, 40);
  }, [data.todayTx, h]);

  return (
    <div className="animate-fade">
      <div className="flex items-center justify-between px-5 pt-1.5">
        <Logo />
        <button type="button" aria-label={t('settings')} onClick={() => app.go('settings')} className="grid size-11 place-items-center rounded-full border-0 bg-forest text-[0.9375rem] font-bold text-lime">{initials(app.shop || t('myShop'))}</button>
      </div>
      <p className="m-0 animate-in px-[22px] pt-[18px] pb-3 text-[1rem] font-medium text-sub-2">{greeting}, <span className="font-bold text-ink">{app.shop || t('myShop')}</span></p>

      {/* Hero: today's sales, the day's climb, and how it was paid. */}
      <section aria-labelledby="sales-h" className="hero mx-4 animate-in rounded-[32px] px-[22px] pt-[22px] pb-[18px] [animation-delay:.1s]">
        <span className="hero-dots" />
        <h2 id="sales-h" className="relative m-0 text-[0.9375rem] font-semibold text-white/80">{t('todaysSales')}</h2>
        <BigMoney className="relative mt-1">{total.toLocaleString('en-IN')}</BigMoney>
        {/* one plain line: how many sales, and the change since yesterday in words */}
        <p className="relative m-0 mt-1 flex flex-wrap items-center gap-1.5 text-[0.9375rem] text-white/80">
          <span>{L({ en: `${split.n} ${split.n === 1 ? 'sale' : 'sales'}`, hi: `${split.n} बिक्री`, hinglish: `${split.n} sale`, ta: `${split.n} விற்பனை` })}</span>
          {delta !== null && delta !== 0 && (
            <span className={cx('flex items-center gap-1 font-semibold', delta > 0 ? 'text-lime' : 'text-white')}>
              · {delta > 0 ? <TrendUp weight="bold" aria-hidden="true" /> : <TrendDown weight="bold" aria-hidden="true" />}
              {delta >= 100
                ? L({ en: `${+(s.total_sales / y.total_sales).toFixed(1)}× yesterday`, hi: `कल का ${+(s.total_sales / y.total_sales).toFixed(1)} गुना`, hinglish: `kal ka ${+(s.total_sales / y.total_sales).toFixed(1)} guna`, ta: `நேற்றை விட ${+(s.total_sales / y.total_sales).toFixed(1)}×` })
                : delta > 0
                  ? L({ en: `${delta}% more than yesterday`, hi: `कल से ${delta}% ज़्यादा`, hinglish: `kal se ${delta}% zyada`, ta: `நேற்றை விட ${delta}% அதிகம்` })
                  : L({ en: `${-delta}% less than yesterday`, hi: `कल से ${-delta}% कम`, hinglish: `kal se ${-delta}% kam`, ta: `நேற்றை விட ${-delta}% குறைவு` })}
            </span>
          )}
        </p>
        {/* the day's climb, only once there is a day to show */}
        {split.n >= 3 && (
          <svg viewBox="0 0 300 40" width="100%" height="40" preserveAspectRatio="none" className="relative mt-3 block overflow-visible" aria-hidden="true">
            <defs><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#C5F27A" stopOpacity=".3" /><stop offset="1" stopColor="#C5F27A" stopOpacity="0" /></linearGradient></defs>
            <path d={spark.area} fill="url(#hg)" style={{ animation: 'm-fade 1.2s .4s both' }} />
            <path d={spark.d} fill="none" stroke="#C5F27A" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ strokeDasharray: 600, animation: 'm-line 1.4s .2s ease-out both' }} />
          </svg>
        )}
        <div className="relative mt-3.5 flex flex-col gap-3 border-t border-white/12 pt-3.5">
          <div className="flex h-2 gap-[3px]" aria-hidden="true">
            {['cash', 'upi', 'udhaar'].map((k) => <span key={k} className="rounded-full transition-[flex] duration-500" style={{ flex: split[k] || (split.n ? 0 : 1), background: PM[k].dot, opacity: split.n ? 1 : 0.25 }} />)}
          </div>
          <dl className="m-0 grid grid-cols-3">
            {['cash', 'upi', 'udhaar'].map((k) => (
              <div key={k} className="flex flex-col">
                <dt className="flex items-center gap-1.5 text-[0.8125rem] text-white/80"><span className="size-[7px] rounded-full" style={{ background: PM[k].dot }} />{L(PM[k].l)}</dt>
                <dd className="num m-0 text-[1.0625rem] font-bold">{R(split[k])}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="mx-4 mt-3 grid animate-in grid-cols-2 gap-2.5 [animation-delay:.18s]">
        <Tile onClick={() => app.go('khata')} icon={<Handshake weight="duotone" />} iconBg="var(--color-udh-tint)" iconFg="var(--color-udh-ink)"
          label={L({ en: 'To collect', hi: 'वसूलना है', hinglish: 'Vasoolna hai', ta: 'வசூலிக்க' })} value={R(collect)}
          sub={L({ en: `${owe.length} customers`, hi: `${owe.length} ग्राहक`, hinglish: `${owe.length} grahak` })} subColor="var(--color-udh-ink)" />
        <Tile onClick={() => app.go('stock')} icon={<Package weight="duotone" />} iconBg="var(--color-paper)" iconFg="var(--color-ink)"
          label={L({ en: 'Running low', hi: 'कम है', hinglish: 'Kam hai', ta: 'குறைவு' })} value={L({ en: `${low.length} items`, hi: `${low.length} सामान`, hinglish: `${low.length} items` })}
          sub={low.length ? `${name0(low[0].name)}${low.length > 1 ? ` +${low.length - 1}` : ''}` : L({ en: 'All stocked', hi: 'सब भरा है', hinglish: 'Sab bhara hai' })} />
      </div>

      <button type="button" onClick={() => app.go(closedToday ? 'closed' : 'closeDay')} className="press lime-fade mx-4 mt-2.5 flex w-[calc(100%-32px)] animate-in items-center gap-3 rounded-[22px] border-0 px-3.5 py-3 text-left [animation-delay:.24s]">
        <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-forest text-[1.125rem] text-lime">{closedToday ? <Check weight="bold" /> : <Calculator weight="duotone" />}</span>
        <span className="flex flex-1 flex-col leading-tight">
          <span className="text-[1rem] font-bold">{closedToday ? t('dayClosed') : t('closeDay')}</span>
          <span className="text-[0.875rem] text-[#3F5A2A]">{closedToday ? L({ en: 'See today’s summary', hi: 'आज का सार देखें', hinglish: 'Aaj ka summary dekhein' }) : L({ en: 'Count cash, takes a minute', hi: 'कैश गिनिए, एक मिनट लगेगा', hinglish: 'Cash giniye, ek minute lagega' })}</span>
        </span>
        <CaretRight weight="bold" className="text-[1.125rem] text-[#2B4A10]" />
      </button>

      <div className="flex animate-in items-baseline justify-between px-[22px] pt-[22px] pb-1 [animation-delay:.3s]">
        <h2 className="m-0 text-[1.25rem] font-extrabold tracking-[-.02em]">{t('today')}</h2>
        <button type="button" onClick={() => app.go('sales')} className="flex items-center gap-1 border-0 bg-transparent py-1.5 pl-3 text-[0.9375rem] font-bold text-forest">{t('seeAll')}<CaretRight weight="bold" className="text-[0.875rem]" /></button>
      </div>
      {data.todayTx.length ? (
        <Card className="mt-1 animate-in [animation-delay:.34s]"><Rows>{data.todayTx.slice(0, 5).map((x) => <EntryRow key={x.id} x={x} app={app} />)}</Rows></Card>
      ) : (
        <Card className="mt-1 py-5">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="text-[1.0625rem] font-bold">{t('noEntries')}</span>
            <span className="text-[0.875rem] text-sub">{t('trySaying')}</span>
            <div className="flex flex-wrap justify-center gap-2">
              {['2 kilo cheeni aur 1 Maggi, 100 rupaye cash', 'Ramesh ne 500 ka samaan udhaar liya', 'Mohan ne 300 wapas diye'].map((q) => (
                <button key={q} type="button" onClick={() => app.handleUtterance(q, 'demo')} className="rounded-full border-0 bg-lime-soft px-3.5 py-2 text-[0.875rem] font-semibold text-forest">“{q}”</button>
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
    <button type="button" onClick={onClick} className="press flex flex-col gap-2 rounded-[24px] border-0 bg-white px-3.5 pt-3 pb-3.5 text-left shadow-tile">
      <span className="flex w-full items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-[11px] text-[1rem]" style={{ background: iconBg, color: iconFg }}>{icon}</span>
        <span className="min-w-0 flex-1 truncate text-[0.875rem] font-semibold text-sub">{label}</span>
        <ArrowUpRight weight="bold" className="shrink-0 text-[0.9375rem] text-faint" />
      </span>
      <span className="flex min-w-0 flex-col leading-[1.15]">
        <span className="num text-[1.5rem] font-extrabold tracking-[-.03em]">{value}</span>
        <span className="truncate text-[0.875rem] font-semibold" style={{ color: subColor || 'var(--color-sub-2)' }}>{sub}</span>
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
    <div className="animate-in">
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
            <div className="flex items-baseline justify-between px-[22px] pt-5 pb-2">
              <h2 className="m-0 text-[1.0625rem] font-extrabold tracking-[-.01em]">{dayLabel(d)}</h2>
              <span className="text-[0.875rem] font-semibold text-sub">{L({ en: `${sales.length} ${sales.length === 1 ? 'sale' : 'sales'}`, hi: `${sales.length} बिक्री`, hinglish: `${sales.length} sale` })} · {R(sales.reduce((a, x) => a + x.amount_paise, 0))}</span>
            </div>
            <Card><Rows>{list.map((x) => <EntryRow key={x.id} x={x} app={app} />)}</Rows></Card>
          </section>
        );
      }) : <Empty icon={<Receipt weight="duotone" />} title={L({ en: 'Nothing found', hi: 'कुछ नहीं मिला', hinglish: 'Kuch nahi mila' })} sub={L({ en: 'Try another item or customer name', hi: 'कोई और सामान या नाम आज़माइए', hinglish: 'Koi aur samaan ya naam try kijiye' })} />}
    </div>
  );
}

// ------------------------------------------------------------------ Khata
const ageStatus = (c, L) => {
  const d = daysSince(c.last_activity);
  if (c.balance_paise <= 0) return { m: c.balance_paise < 0 ? `${L({ en: 'Advance', hi: 'एडवांस', hinglish: 'Advance' })} ${R(-c.balance_paise)}` : L({ en: 'All paid up', hi: 'सब चुकता', hinglish: 'Sab chukta' }), mc: 'var(--color-cash-ink)', dot: 'var(--color-cash)' };
  if (d == null) return { m: L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' }), mc: 'var(--color-sub)', dot: 'var(--color-warn)' };
  if (d >= 15) return { m: L({ en: `${d} days · time to ask`, hi: `${d} दिन · माँगने का समय`, hinglish: `${d} din · maangne ka time` }), mc: 'var(--color-udh-ink)', dot: 'var(--color-udh)' };
  return { m: d === 0 ? L({ en: 'Since today', hi: 'आज से', hinglish: 'Aaj se' }) : d === 1 ? L({ en: 'Since yesterday', hi: 'कल से', hinglish: 'Kal se' }) : L({ en: `For ${d} days`, hi: `${d} दिन से`, hinglish: `${d} din se` }), mc: 'var(--color-sub)', dot: d >= 8 ? 'var(--color-warn)' : 'var(--color-cash)' };
};

export function Khata({ app }) {
  const { t, L, data } = app;
  const [q, setQ] = useState('');
  const owe = data.customers.filter((c) => c.balance_paise > 0);
  const total = owe.reduce((a, c) => a + c.balance_paise, 0);
  const ql = q.trim().toLowerCase();
  const list = [...data.customers].sort((a, b) => b.balance_paise - a.balance_paise).filter((c) => !ql || c.name.toLowerCase().includes(ql) || (c.note || '').toLowerCase().includes(ql) || (c.aliases || []).some((a) => a.toLowerCase().includes(ql)));
  return (
    <div className="animate-fade">
      <PageTitle right={<button type="button" onClick={() => app.openSheet('newCustomer')} className="flex h-11 items-center gap-1.5 rounded-full border-0 bg-ink px-4 text-[0.9375rem] font-semibold text-white"><Plus weight="bold" />{L({ en: 'Add', hi: 'जोड़ें', hinglish: 'Add' })}</button>}>{t('khataTitle')}</PageTitle>
      <section className="peach mx-4 mt-3.5 animate-in rounded-[30px] px-[22px] py-5">
        <h2 className="m-0 text-[0.9375rem] font-semibold text-udh-deep">{L({ en: 'To collect', hi: 'वसूलना है', hinglish: 'Vasoolna hai', ta: 'வசூலிக்க' })}</h2>
        <BigMoney size={48} symbolColor="var(--color-udh-ink)" className="mt-0.5">{digits(total)}</BigMoney>
        <div className="mt-3.5 flex gap-4 text-[0.875rem]">
          <span className="flex flex-col leading-tight"><span className="text-udh-deep">{L({ en: 'Customers', hi: 'ग्राहक', hinglish: 'Grahak' })}</span><span className="text-[1.0625rem] font-bold">{owe.length}</span></span>
          <span className="w-px bg-udh-deep/15" />
          <span className="flex flex-col leading-tight"><span className="text-udh-deep">{L({ en: 'Got back this week', hi: 'इस हफ़्ते वापस मिले', hinglish: 'Is hafte wapas mile' })}</span><span className="num text-[1.0625rem] font-bold text-cash-ink">{R(data.snapshot.week.collections)}</span></span>
        </div>
      </section>
      <Field className="mt-3" icon={<MagnifyingGlass weight="bold" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder={L({ en: 'Name', hi: 'नाम', hinglish: 'Naam' })} aria-label={t('search')} type="search" />
      {list.length ? (
        <Card className="mt-3">
          <Rows>
            {list.map((c, i) => {
              const st = ageStatus(c, L);
              return (
                <button key={c.id} type="button" onClick={() => app.go('customer', { id: c.id })} className="flex w-full animate-in items-center gap-3 border-0 bg-transparent py-3 text-left" style={{ animationDelay: `${Math.min(i, 10) * 0.04}s` }}>
                  <Avatar name={c.name} dot={st.dot} />
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="truncate text-[1rem] font-semibold">{c.name}{c.note ? <span className="font-medium text-sub"> · {c.note}</span> : null}</span>
                    <span className="text-[0.875rem] font-medium" style={{ color: st.mc }}>{st.m}</span>
                  </span>
                  <span className="num text-[1rem] font-bold">{c.balance_paise > 0 ? R(c.balance_paise) : L({ en: 'Settled', hi: 'चुकता', hinglish: 'Chukta' })}</span>
                </button>
              );
            })}
          </Rows>
        </Card>
      ) : (
        <Empty icon={<UserPlus weight="duotone" />} title={L({ en: 'No customer found', hi: 'कोई ग्राहक नहीं मिला', hinglish: 'Koi grahak nahi mila' })} sub={L({ en: 'Say “Deepak ne 200 udhaar liya” to open a new khata.', hi: 'बोलिए "दीपक ने 200 उधार लिया" — नया खाता खुल जाएगा।', hinglish: 'Boliye "Deepak ne 200 udhaar liya" — naya khata khul jayega.' })} />
      )}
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
  async function remind() {
    const shop = app.shop || L({ en: 'our shop', hi: 'हमारी दुकान', hinglish: 'hamari dukaan' });
    // With the shop's UPI ID saved, the message ends with a link that opens any UPI app with the amount filled in
    const pay = payPageUrl(location.origin, { vpa: app.upi, name: app.shop || '', amount: bal / 100, note: `${c.name} udhaar` });
    app.share(L({
      hi: `नमस्ते ${c.name} जी, ${shop} में आपका ${inr(bal)} बाकी है। सुविधा हो तो चुका दीजिए। धन्यवाद!`,
      hinglish: `Namaste ${c.name} ji, ${shop} mein aapka ${inr(bal)} baaki hai. Suvidha ho to chuka dijiye. Dhanyavaad!`,
      en: `Hello ${c.name}, your balance at ${shop} is ${inr(bal)}. Please clear it when convenient. Thank you!`,
    }) + (pay ? `\n\n${L({ en: 'Pay by UPI', hi: 'UPI से भुगतान करें', hinglish: 'UPI se pay karein' })}: ${pay}` : ''));
  }
  const since = c.created_at ? new Date(c.created_at).getFullYear() : null;
  return (
    <div className="flex min-h-[calc(100dvh-24px)] animate-in flex-col">
      <div className="flex items-center justify-between px-5 pt-1">
        <CircleButton label={t('close')} onClick={() => app.go('khata')}><ArrowLeftIcon /></CircleButton>
        {bal > 0 && <CircleButton label={L({ en: 'Send a reminder on WhatsApp', hi: 'WhatsApp पर याद दिलाएँ', hinglish: 'WhatsApp par yaad dilayein' })} onClick={remind} className="text-[1.125rem] text-forest"><BellRinging weight="duotone" /></CircleButton>}
      </div>
      <div className="flex flex-col items-center gap-1 pt-2.5 text-center">
        <Avatar name={c.name} size={72} className="text-[1.5rem] font-extrabold" />
        <h1 className="m-0 mt-1.5 text-[1.375rem] font-extrabold tracking-[-.02em]">{c.name}</h1>
        <span className="text-[0.875rem] text-sub">{[c.note, since && L({ en: `customer since ${since}`, hi: `${since} से ग्राहक`, hinglish: `${since} se grahak` })].filter(Boolean).join(' · ')}</span>
        <span className="mt-3.5 text-[0.875rem] font-semibold" style={{ color: bal > 0 ? 'var(--color-udh-ink)' : 'var(--color-cash-ink)' }}>{bal > 0 ? L({ en: 'Owes you', hi: 'आपका बाकी', hinglish: 'Aapka baaki' }) : bal < 0 ? t('advance') : L({ en: 'All settled', hi: 'सब चुकता', hinglish: 'Sab chukta' })}</span>
        <span className="num text-[3.25rem] leading-none font-extrabold tracking-[-.045em]" style={{ color: bal > 0 ? 'var(--color-ink)' : 'var(--color-cash-ink)' }}>{R(bal)}</span>
      </div>
      <div className="mx-4 mt-5 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => app.openSheet('touch', { type: 'credit_sale', customerId: c.id })} className="press flex h-12 items-center justify-center gap-1.5 rounded-full border-0 bg-udh-tint text-[0.9375rem] font-bold text-udh-ink"><Handshake weight="duotone" />{L({ en: 'Gave udhaar', hi: 'उधार दिया', hinglish: 'Udhaar diya' })}</button>
        <button type="button" onClick={() => app.openSheet('touch', { type: 'collection', customerId: c.id })} className="press flex h-12 items-center justify-center gap-1.5 rounded-full border-0 bg-cash-tint text-[0.9375rem] font-bold text-cash-ink"><Coins weight="duotone" />{L({ en: 'Other amount', hi: 'और रकम', hinglish: 'Aur amount' })}</button>
      </div>
      {c.history.length ? (
        <Card className="mt-3 px-4 py-1.5"><Rows>{c.history.map((x) => <EntryRow key={x.id} x={{ ...x, customer_name: null }} app={app} showDate />)}</Rows></Card>
      ) : <Empty icon={<Receipt weight="duotone" />} title={L({ en: 'No entries yet', hi: 'अभी कोई एंट्री नहीं', hinglish: 'Abhi koi entry nahi' })} />}
      {bal > 0 && (
        <div className="sticky bottom-0 z-[5] mt-auto flex flex-col gap-2.5 bg-[linear-gradient(180deg,rgba(243,244,240,0),#F3F4F0_30%)] px-4 pt-3.5 pb-[max(22px,env(safe-area-inset-bottom))]">
          <span className="pl-1.5 text-[0.875rem] font-semibold text-sub-2">{L({ en: 'Got money back', hi: 'पैसे वापस मिले', hinglish: 'Paise wapas mile' })}</span>
          <div className="grid grid-cols-[1fr_1fr_1.3fr] gap-2">
            {[20000, 50000].filter((v) => v < bal).map((v) => <button key={v} type="button" disabled={gotBusyState} onClick={() => got(v)} className="press h-[58px] rounded-full border-0 bg-white text-[1.0625rem] font-bold shadow-card">{R(v)}</button>)}
            <button type="button" disabled={gotBusyState} onClick={() => got(bal)} className="press col-start-3 h-[58px] rounded-full border-0 bg-forest text-[1.0625rem] font-bold text-lime">{L({ en: 'All', hi: 'पूरे', hinglish: 'Poore' })} {R(bal)}</button>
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
  const rows = useRecent(app, 7);
  return useMemo(() => {
    const sold = {};
    for (const x of rows || []) {
      if (!live(x) || !payOf(x)) continue;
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

export function Stock({ app }) {
  const { t, L, data } = app;
  const [tab, setTab] = useState('items');
  const rates = useRates(app);
  const items = data.products.map((p) => stockView(p, rates)).sort((a, b) => (b.crit - a.crit) || (b.warn - a.warn) || ((a.days ?? 999) - (b.days ?? 999)));
  const soon = items.filter((i) => i.crit || i.warn);
  return (
    <div className="animate-fade">
      <PageTitle>{t('stockTitle')}</PageTitle>
      {/* Stock has its own mic: here every sentence is a count, never a sale */}
      <button type="button" onClick={app.onStockMic} className="mx-4 mt-3 flex min-h-[60px] w-[calc(100%-32px)] items-center gap-3 rounded-[24px] border-0 bg-forest px-4 py-3 text-left text-white">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-lime text-[1.25rem] text-forest"><Microphone weight="fill" /></span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-[1rem] font-bold">{L({ en: 'Count stock by voice', hi: 'बोलकर माल गिनें', hinglish: 'Bolkar stock ginein' })}</span>
          <span className="truncate text-[0.875rem] text-white/70">{L({ en: '“Maggi 20, cheeni 15 kilo” · “20 Maggi aaye” · “atta khatam”', hi: '“मैगी 20, चीनी 15 किलो” · “20 मैगी आए”', hinglish: '“Maggi 20, cheeni 15 kilo” · “20 Maggi aaye”' })}</span>
        </span>
      </button>
      <Segmented className="mt-3" value={tab} onChange={setTab} label={t('stockTitle')} options={[['items', L({ en: 'Items', hi: 'सामान', hinglish: 'Items' })], ['sup', L({ en: 'Suppliers', hi: 'सप्लायर', hinglish: 'Suppliers' })]]} />
      {tab === 'items' ? (
        <>
          <section className="hero-quiet mx-4 mt-3.5 flex animate-in flex-col gap-3.5 rounded-[28px] p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <h2 className="m-0 text-[1.3125rem] leading-tight font-extrabold tracking-[-.02em]">{soon.length ? L({ en: `${soon.length} items will run out soon`, hi: `${soon.length} सामान जल्दी ख़त्म होंगे`, hinglish: `${soon.length} items jaldi khatam honge` }) : L({ en: 'Everything is stocked', hi: 'सब सामान भरा है', hinglish: 'Sab samaan bhara hai' })}</h2>
                <span className="text-[0.875rem] text-white/72">{L({ en: 'Worked out from how fast they sell', hi: 'बिक्री की रफ़्तार से निकाला', hinglish: 'Bikri ki raftaar se nikala' })}</span>
              </div>
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-lime/16 text-[1.25rem] text-lime"><WarningCircle weight="duotone" /></span>
            </div>
            {soon.length > 0 && <PrimaryButton tone="lime" className="h-[52px] text-[1rem]" onClick={() => app.go('order')}>{store.get('orderedOn', '') === istToday() ? L({ en: 'Ordered today · view list', hi: 'आज ऑर्डर हुआ · सूची देखें', hinglish: 'Aaj order hua · list dekhein' }) : L({ en: 'Make order list', hi: 'ऑर्डर सूची बनाएँ', hinglish: 'Order list banayein' })}<ArrowRight weight="bold" /></PrimaryButton>}
          </section>
          {items.length ? (
            <Card className="mt-3 px-4">
              <Rows>
                {items.map((i, k) => {
                  const c = i.crit ? 'var(--color-udh)' : i.warn ? 'var(--color-warn)' : 'var(--color-cash)';
                  const fg = i.crit ? 'var(--color-udh-ink)' : i.warn ? 'var(--color-warn-ink)' : 'var(--color-cash-ink)';
                  return (
                    <button key={i.id} type="button" onClick={() => app.openSheet('product', i.id)} ref={i.id === app.screen.highlight ? (el) => el?.scrollIntoView({ block: 'center', behavior: 'smooth' }) : undefined}
                      className={cx('flex w-full animate-in items-center gap-3.5 border-0 bg-transparent py-[13px] text-left', i.id === app.screen.highlight && 'rounded-2xl bg-lime-soft px-2')} style={{ animationDelay: `${Math.min(k, 10) * 0.04}s` }}>
                      <span className="grid size-[46px] shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${c} 0 ${i.pct}%, #EEF0EA ${i.pct}% 100%)` }} aria-hidden="true">
                        <span className="grid size-9 place-items-center rounded-full bg-white text-[0.8125rem] font-extrabold" style={{ color: fg }}>{i.days != null ? `${Math.min(i.days, 99)}d` : '—'}</span>
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className="truncate text-[1rem] font-semibold">{name0(i.name)}</span>
                        <span className="text-[0.875rem] text-sub">{qtyFmt(i.quantity)} {i.unit} {L({ en: 'left', hi: 'बचा', hinglish: 'bacha' })}{i.rate > 0 ? ` · ${(() => { const r = i.rate < 10 ? +i.rate.toFixed(1) : Math.round(i.rate); return L({ en: `sells ~${r}/day`, hi: `रोज़ ~${r} बिकता`, hinglish: `roz ~${r} bikta`, ta: `தினம் ~${r}` }); })()}` : ''}</span>
                      </span>
                      <span className="text-right text-[0.875rem] font-bold" style={{ color: fg }}>{i.crit ? L({ en: 'Order now', hi: 'अभी मँगाएँ', hinglish: 'Abhi mangayein' }) : i.warn ? L({ en: 'This week', hi: 'इस हफ़्ते', hinglish: 'Is hafte' }) : L({ en: 'Good', hi: 'ठीक', hinglish: 'Theek' })}</span>
                    </button>
                  );
                })}
              </Rows>
            </Card>
          ) : <Empty icon={<Package weight="duotone" />} title={L({ en: 'No items yet', hi: 'अभी कोई सामान नहीं', hinglish: 'Abhi koi samaan nahi' })} sub={L({ en: 'Say “Cheeni ke 20 kilo aaye” to add stock.', hi: 'बोलिए "चीनी के 20 किलो आए"', hinglish: 'Boliye "Cheeni ke 20 kilo aaye"' })} />}
          <button type="button" onClick={() => app.openSheet('entry', { type: 'stock_purchase' })} className="mx-4 mt-2.5 flex h-14 w-[calc(100%-32px)] items-center justify-center gap-2 rounded-full border-[1.5px] border-dashed border-[#C9CDC2] bg-transparent text-[1rem] font-semibold"><Plus weight="bold" />{L({ en: 'Record a stock purchase', hi: 'माल ख़रीद लिखें', hinglish: 'Maal kharid likhein' })}</button>
        </>
      ) : <Suppliers app={app} />}
    </div>
  );
}

function Suppliers({ app }) {
  const { L, data } = app;
  const rows = useRecent(app, 30);
  const buys = (rows || []).filter((x) => live(x) && x.type === 'stock_purchase');
  const by = new Map();
  for (const x of buys) {
    const k = x.supplier || L({ en: 'Other', hi: 'अन्य', hinglish: 'Other' });
    const g = by.get(k) || { n: k, total: 0, bills: 0, last: x.business_date, due: null };
    g.total += x.amount_paise; g.bills += 1; if (x.business_date > g.last) g.last = x.business_date;
    if (x.due_date && x.due_date >= istToday() && (!g.due || x.due_date < g.due)) g.due = x.due_date;
    by.set(k, g);
  }
  const list = [...by.values()].sort((a, b) => b.total - a.total);
  const month = buys.reduce((a, x) => a + x.amount_paise, 0);
  const next = list.filter((g) => g.due).sort((a, b) => a.due.localeCompare(b.due))[0];
  return (
    <>
      <section className="mx-4 mt-3.5 flex animate-in flex-col gap-0.5 rounded-[28px] bg-white px-[22px] py-5">
        <h2 className="m-0 text-[0.875rem] font-semibold text-sub">{L({ en: 'Spent on stock this week', hi: 'इस हफ़्ते माल पर ख़र्च', hinglish: 'Is hafte maal par kharch' })}</h2>
        <BigMoney size={44} symbolColor="var(--color-sub)">{digits(data.snapshot.week.stock_purchases)}</BigMoney>
        <span className="mt-1 text-[0.875rem] text-sub-2">{next ? L({ en: `Next due: ${next.n} on ${shortDate(next.due)}`, hi: `अगला भुगतान: ${next.n}, ${shortDate(next.due)}`, hinglish: `Agla payment: ${next.n}, ${shortDate(next.due)}` }) : L({ en: `Last 30 days: ${R(month)} in ${buys.length} bills`, hi: `30 दिन: ${R(month)}, ${buys.length} बिल`, hinglish: `30 din: ${R(month)}, ${buys.length} bills` })}</span>
      </section>
      {list.length ? (
        <Card className="mt-3 px-4">
          <Rows>
            {list.map((g) => (
              <button key={g.n} type="button" onClick={() => app.openSheet('entry', { type: 'stock_purchase', supplier: g.n })} className="flex w-full items-center gap-3 border-0 bg-transparent py-3.5 text-left">
                <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-paper text-[1.125rem] text-forest"><Truck weight="duotone" /></span>
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-[1rem] font-semibold">{g.n}</span>
                  <span className="text-[0.875rem] text-sub">{L({ en: `${g.bills} bills · last ${shortDate(g.last)}`, hi: `${g.bills} बिल · आख़िरी ${shortDate(g.last)}`, hinglish: `${g.bills} bills · last ${shortDate(g.last)}` })}{g.due ? ` · ${L({ en: 'pay by', hi: 'देय', hinglish: 'dena' })} ${shortDate(g.due)}` : ''}</span>
                </span>
                <span className="flex flex-col items-end leading-tight"><span className="num text-[1rem] font-bold">{R(g.total)}</span><span className="text-[0.8125rem] font-bold text-cash-ink">{L({ en: 'New purchase', hi: 'नई ख़रीद', hinglish: 'Nayi kharid' })}</span></span>
              </button>
            ))}
          </Rows>
        </Card>
      ) : <Empty icon={<Truck weight="duotone" />} title={L({ en: 'No purchases yet', hi: 'अभी कोई ख़रीद नहीं', hinglish: 'Abhi koi kharid nahi' })} sub={L({ en: 'Say “Sharma Traders se 5000 ka maal aaya”.', hi: 'बोलिए "शर्मा ट्रेडर्स से 5000 का माल आया"', hinglish: 'Boliye "Sharma Traders se 5000 ka maal aaya"' })} />}
    </>
  );
}

// ------------------------------------------------------------------ Order list
export function OrderList({ app }) {
  const { t, L, data } = app;
  const rates = useRates(app);
  const items = data.products.map((p) => stockView(p, rates)).filter((i) => i.crit || i.warn);
  const need = (i) => Math.max(1, Math.ceil(i.rate > 0 ? i.rate * 7 - i.quantity : i.low_threshold * 3 - i.quantity));
  const [qty, setQty] = useState({});
  const [ordered, setOrdered] = useState(store.get('orderedOn', '') === istToday());
  const q = (i) => qty[i.id] ?? need(i);
  const step = (i) => (need(i) >= 20 ? 5 : 1);
  const bump = (i, d) => { setQty((s) => ({ ...s, [i.id]: Math.max(0, q(i) + d) })); setOrdered(false); };
  const text = [`${app.shop || t('myShop')} — ${L({ en: 'order', hi: 'ऑर्डर', hinglish: 'order' })} ${shortDate(istToday(), 'long')}`, ...items.filter((i) => q(i) > 0).map((i) => `• ${name0(i.name)}: ${q(i)} ${i.unit}`)].join('\n');
  return (
    <div className="flex min-h-[calc(100dvh-24px)] animate-in flex-col">
      <TopBar title={L({ en: 'Order list', hi: 'ऑर्डर सूची', hinglish: 'Order list' })} onBack={() => app.go('stock')} back={t('close')} />
      <div className="flex flex-col gap-1 px-[22px] pt-[18px]">
        <h2 className="m-0 text-[1.875rem] leading-[1.08] font-extrabold tracking-[-.035em]">{L({ en: 'Enough for about a week', hi: 'लगभग एक हफ़्ते के लिए', hinglish: 'Lagbhag ek hafte ke liye' })}</h2>
        <span className="text-[0.9375rem] text-sub-2">{L({ en: 'These amounts come from your sales. Change any of them.', hi: 'ये मात्रा आपकी बिक्री से है। कोई भी बदलिए।', hinglish: 'Yeh matra aapki bikri se hai. Koi bhi badaliye.' })}</span>
      </div>
      {items.length ? (
        <Card className="mt-3.5 px-4 py-1.5">
          <Rows>
            {items.map((i) => (
              <div key={i.id} className="flex items-center gap-2.5 py-[11px]">
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-[1rem] font-semibold">{name0(i.name)}</span>
                  <span className="text-[0.8125rem] font-semibold text-udh-ink">{i.days != null ? L({ en: `${i.days} days left`, hi: `${i.days} दिन बचे`, hinglish: `${i.days} din bache` }) : `${qtyFmt(i.quantity)} ${i.unit} ${L({ en: 'left', hi: 'बचा', hinglish: 'bacha' })}`}</span>
                </span>
                <Stepper value={`${q(i)} ${i.unit}`} onDec={() => bump(i, -step(i))} onInc={() => bump(i, step(i))} labelDec={L({ en: 'Less', hi: 'कम', hinglish: 'Kam' })} labelInc={L({ en: 'More', hi: 'ज़्यादा', hinglish: 'Zyada' })} />
              </div>
            ))}
          </Rows>
        </Card>
      ) : <Empty icon={<Check weight="bold" />} title={L({ en: 'Nothing to order', hi: 'कुछ मँगाना नहीं', hinglish: 'Kuch mangana nahi' })} />}
      {items.length > 0 && (
        <div className="sticky bottom-[22px] z-[5] mx-4 mt-auto grid grid-cols-[60px_1fr] gap-2.5 pt-6">
          <button type="button" aria-label={L({ en: 'Share list', hi: 'सूची भेजें', hinglish: 'List bhejein' })} onClick={() => app.share(text)} className="grid h-[60px] place-items-center rounded-full border-0 bg-white text-[1.3125rem] shadow-card"><ShareNetwork weight="duotone" /></button>
          <PrimaryButton tone={ordered ? 'soft' : 'forest'} className="h-[60px]" onClick={() => { const v = !ordered; setOrdered(v); store.set('orderedOn', v ? istToday() : ''); if (v) app.showToast(L({ en: 'Marked as ordered', hi: 'ऑर्डर हो गया', hinglish: 'Order mark ho gaya' })); }}>
            {ordered ? <><Check weight="bold" />{L({ en: 'Ordered today', hi: 'आज ऑर्डर हुआ', hinglish: 'Aaj order hua' })}</> : <><Phone weight="duotone" />{L({ en: 'Mark as ordered', hi: 'ऑर्डर हुआ', hinglish: 'Order ho gaya' })}</>}
          </PrimaryButton>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Stats
export function Stats({ app }) {
  const { t, L, data } = app;
  const [per, setPer] = useState('today');
  const rows = useRecent(app, 8);
  const snap = data.snapshot;
  const today = istToday();
  const range = per === 'today' ? [today, today] : per === 'yesterday' ? [addDays(today, -1), addDays(today, -1)] : [addDays(today, -6), today];
  const inRange = (rows || []).filter((x) => live(x) && x.business_date >= range[0] && x.business_date <= range[1]);
  const s = per === 'today' ? snap.today : per === 'yesterday' ? snap.yesterday : snap.week;
  const prev = per === 'today' ? snap.yesterday.total_sales : per === 'yesterday' ? (snap.series[snap.series.length - 3]?.sales ?? 0) : null;
  const delta = prev > 0 && s.total_sales > 0 ? Math.round(((s.total_sales - prev) / prev) * 100) : null;
  const wd = new Intl.DateTimeFormat(app.lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'narrow', timeZone: 'Asia/Kolkata' });
  const bars = per === 'week'
    ? snap.series.map((d) => [wd.format(new Date(`${d.d}T12:00:00+05:30`)), d.sales])
    : [8, 10, 12, 14, 16, 18, 20].map((h0) => [h0 === 12 ? '12p' : h0 < 12 ? `${h0}a` : `${h0 - 12}p`, inRange.filter((x) => payOf(x) && hourIST(x.created_at) >= (h0 === 8 ? 0 : h0) && hourIST(x.created_at) < (h0 === 20 ? 24 : h0 + 2)).reduce((a, x) => a + x.amount_paise, 0)]);
  const bmax = Math.max(1, ...bars.map((b) => b[1]));
  const mix = splitOf(inRange);
  const mixTotal = mix.cash + mix.upi + mix.udhaar;
  const pct = (v) => (mixTotal ? Math.round((v / mixTotal) * 100) : 0);
  const [pc, pu] = [pct(mix.cash), pct(mix.upi)];
  const top = useMemo(() => {
    const m = {};
    for (const x of inRange) if (payOf(x)) for (const i of x.items || []) {
      const n = name0(i.name || i.product_name || ''); if (!n) continue;
      const a = i.amount_paise ?? (i.amount != null ? Math.round(i.amount * 100) : 0);
      m[n] = m[n] || { n, q: 0, u: i.unit || '', a: 0 }; m[n].q += Number(i.quantity) || 0; m[n].a += a;
    }
    return Object.values(m).sort((a, b) => b.a - a.a).slice(0, 4);
  }, [inRange]);
  async function hear() {
    const period = per === 'week' ? { key: 'week', from: range[0], to: today } : { key: per, from: range[0], to: range[1] };
    try { const a = await api('/api/ask', { method: 'POST', body: { query: { intent: 'daily_summary', period } } }); app.speak(a.text, { force: true }); app.showToast(tr(a.text, app.lang)); } catch (e) { app.showToast(e.message, true); }
  }
  const label = { today: L({ en: 'Today so far', hi: 'आज अब तक', hinglish: 'Aaj ab tak' }), yesterday: t('yesterday'), week: L({ en: 'Last 7 days', hi: 'पिछले 7 दिन', hinglish: 'Pichhle 7 din' }) }[per];
  return (
    <div className="animate-fade">
      <PageTitle>{L({ en: 'Stats', hi: 'हिसाब', hinglish: 'Hisaab', ta: 'புள்ளிவிவரம்' })}</PageTitle>
      <Segmented className="mt-3" value={per} onChange={setPer} label={L({ en: 'Period', hi: 'समय', hinglish: 'Samay' })} options={[['today', t('today')], ['yesterday', t('yesterday')], ['week', L({ en: 'Week', hi: 'हफ़्ता', hinglish: 'Hafta' })]]} />
      <section className="hero-quiet mx-4 mt-3 rounded-[30px] p-[22px] shadow-[0_24px_40px_-22px_rgba(10,42,31,.6)]">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col">
            <h2 className="m-0 text-[0.875rem] font-normal text-white/72">{label}</h2>
            <span className="num text-[2.5rem] leading-[1.05] font-extrabold tracking-[-.04em]">{R(s.total_sales)}</span>
          </div>
          <div className="flex flex-col items-end gap-2">
            {delta !== null && delta !== 0 && <span className={cx('flex h-7 items-center gap-0.5 rounded-full px-2.5 text-[0.875rem] font-extrabold', delta > 0 ? 'bg-lime text-forest' : 'bg-white/12 text-white')}>{delta > 0 ? <TrendUp weight="bold" /> : <TrendDown weight="bold" />}{/* "15×" reads better than "1400%" */ delta >= 100 ? `${+(s.total_sales / prev).toFixed(s.total_sales < 10 * prev ? 1 : 0)}×` : `${Math.abs(delta)}%`}</span>}
            <button type="button" onClick={hear} className="flex h-9 items-center gap-1.5 rounded-full border-0 bg-white/10 px-3 text-[0.875rem] font-bold text-white"><SpeakerHigh weight="duotone" />{L({ en: 'Hear it', hi: 'सुनिए', hinglish: 'Suniye' })}</button>
          </div>
        </div>
        <span className="text-[0.875rem] text-white/60">{delta !== null ? (per === 'today' ? t('vsYesterday') : L({ en: 'vs the day before', hi: 'परसों से', hinglish: 'parson se' })) : t('notProfit')}</span>
        <div className="mt-4 flex h-[120px] items-end gap-2" role="img" aria-label={`${label}: ${bars.map((b) => `${b[0]} ${R(b[1])}`).join(', ')}`}>
          {bars.map(([d, v], i) => (
            <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <span className="text-[0.75rem] font-bold text-lime" style={{ opacity: v === bmax && v > 0 ? 1 : 0 }}>{L({ en: 'Best', hi: 'सबसे', hinglish: 'Best' })}</span>
              <span className="w-full origin-bottom rounded-[10px]" style={{ height: `${Math.max(4, (v / bmax) * 88)}%`, background: v === bmax && v > 0 ? 'var(--color-lime)' : 'rgba(255,255,255,.2)', animation: `m-grow .6s ${i * 0.05}s var(--ease-out-soft) both` }} />
              <span className="text-[0.8125rem] text-white/78">{d}</span>
            </div>
          ))}
        </div>
      </section>

      <Card className="mt-3 flex items-center gap-[18px] p-[18px]">
        <span className="grid size-24 shrink-0 place-items-center rounded-full" style={{ background: mixTotal ? `conic-gradient(var(--color-cash) 0 ${pc}%, var(--color-upi) ${pc}% ${pc + pu}%, var(--color-udh) ${pc + pu}% 100%)` : 'var(--color-line)' }} aria-hidden="true">
          <span className="flex size-[66px] flex-col items-center justify-center rounded-full bg-white leading-none"><span className="text-[1.125rem] font-extrabold">{pc}%</span><span className="text-[0.75rem] text-sub">{L(PM.cash.l).toLowerCase()}</span></span>
        </span>
        <div className="flex flex-1 flex-col gap-2">
          {['cash', 'upi', 'udhaar'].map((k) => (
            <div key={k} className="flex items-center gap-2 text-[0.9375rem]"><span className="size-[9px] rounded-[3px]" style={{ background: PM[k].bg }} /><span className="flex-1 text-[#3B423A]">{L(PM[k].l)}</span><span className="num font-bold">{R(mix[k])}</span></div>
          ))}
        </div>
      </Card>

      <Card className="mt-3 px-4 py-1.5">
        <Rows>
          {[[KIND.got, s.collections, L({ en: 'Old udhaar paid back, not a sale', hi: 'पुराना उधार, बिक्री नहीं', hinglish: 'Purana udhaar, bikri nahi' })], [KIND.exp, s.expenses], [KIND.stock, s.stock_purchases], [KIND.udhaar, s.outstanding, L({ en: 'Owed to you, all customers', hi: 'सब ग्राहकों का बाकी', hinglish: 'Sab grahakon ka baaki' })]].map(([m, v, note], n) => (
            <div key={n} className="flex items-center gap-3 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl text-[1rem]" style={{ background: m.tint, color: m.fg }}><m.Icon weight="duotone" /></span>
              <span className="flex flex-1 flex-col leading-tight"><span className="text-[0.9375rem] font-semibold">{n === 3 ? L({ en: 'Udhaar to collect', hi: 'वसूलना है', hinglish: 'Vasoolna hai' }) : L(m.l)}</span>{note && <span className="text-[0.875rem] text-sub">{note}</span>}</span>
              <span className="num text-[1rem] font-bold" style={{ color: m.amt }}>{R(v)}</span>
            </div>
          ))}
        </Rows>
      </Card>

      {top.length > 0 && (
        <Card className="mt-3 px-4 py-1.5">
          <h2 className="m-0 pt-3 pb-1.5 text-[1rem] font-extrabold">{L({ en: 'Best sellers', hi: 'सबसे ज़्यादा बिके', hinglish: 'Sabse zyada bike' })}</h2>
          {top.map((x) => (
            <div key={x.n} className="flex flex-col gap-1.5 border-t border-line py-2.5">
              <div className="flex items-center gap-2.5"><span className="flex-1 text-[0.9375rem] font-semibold">{x.n}</span><span className="text-[0.875rem] text-sub">{qtyFmt(x.q)} {x.u}</span><span className="num w-[76px] text-right text-[0.9375rem] font-bold">{R(x.a)}</span></div>
              <span className="h-[5px] overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-[linear-gradient(90deg,#17A86B,#C5F27A)]" style={{ width: `${Math.round((x.a / top[0].a) * 100)}%` }} /></span>
            </div>
          ))}
        </Card>
      )}
      <button type="button" onClick={() => app.go('sales')} className="mx-4 mt-3 flex h-14 w-[calc(100%-32px)] items-center justify-center gap-2 rounded-full border-0 bg-white text-[1rem] font-bold shadow-card"><Receipt weight="duotone" />{t('allEntries')}</button>
    </div>
  );
}

// ------------------------------------------------------------------ Close the day
const NOTES = [500, 200, 100, 50, 20, 10];
export function CloseDay({ app }) {
  const { t, L, data } = app;
  const key = 'drawer.' + istToday();
  const [d, setD] = useState(() => store.get(key, { notes: {}, coins: 0 }));
  const [opening, setOpening] = useState(() => Number(store.get('openingCash', 2000)));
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
  function close() {
    store.set('closedDays', [...new Set([...store.get('closedDays', []), istToday()])].slice(-120));
    store.set('close.' + istToday(), { expected, counted, diff, upi });
    store.set('openingCash', opening);
    buzz([20, 60, 20]);
    app.go('closed');
  }
  const diffColor = !touched ? 'var(--color-sub)' : diff === 0 ? 'var(--color-cash-ink)' : diff < 0 ? 'var(--color-udh-ink)' : 'var(--color-upi-ink)';
  return (
    <div className="flex min-h-[calc(100dvh-24px)] animate-in flex-col">
      <TopBar title={t('closeDay')} onBack={() => app.go('home')} back={t('close')} />
      <h2 className="m-0 px-[22px] pt-4 text-[1.75rem] leading-[1.1] font-extrabold tracking-[-.035em]">{L({ en: 'Count the cash in your drawer', hi: 'गल्ले का कैश गिनिए', hinglish: 'Galle ka cash giniye' })}</h2>
      <Card className="mt-3.5">
        <Rows>
          {NOTES.map((v) => {
            const n = d.notes[v] || 0;
            return (
              <div key={v} className="flex items-center gap-2.5 py-2">
                <span className="grid h-[34px] w-[60px] place-items-center rounded-lg bg-cash-tint text-[0.875rem] font-extrabold text-cash-ink shadow-[inset_0_0_0_1px_rgba(14,107,67,.14)]">₹{v}</span>
                <span className="num flex-1 text-[0.875rem] text-sub">{R(v * n * 100)}</span>
                <Stepper value={n} minW={34} onDec={() => upd({ ...d, notes: { ...d.notes, [v]: Math.max(0, n - 1) } })} onInc={() => upd({ ...d, notes: { ...d.notes, [v]: n + 1 } })}
                  labelDec={L({ en: `One less ₹${v} note`, hi: `₹${v} का एक नोट कम`, hinglish: `₹${v} ka ek note kam` })} labelInc={L({ en: `One more ₹${v} note`, hi: `₹${v} का एक नोट और`, hinglish: `₹${v} ka ek note aur` })} />
              </div>
            );
          })}
          <div className="flex items-center gap-2.5 py-2">
            <span className="grid h-[34px] w-[60px] place-items-center rounded-lg bg-paper text-[1.125rem] text-sub"><Coins weight="duotone" /></span>
            <span className="flex-1 text-[0.875rem] text-sub">{L({ en: 'Coins', hi: 'सिक्के', hinglish: 'Sikke' })}</span>
            <Stepper value={R((d.coins || 0) * 100)} minW={56} onDec={() => upd({ ...d, coins: Math.max(0, (d.coins || 0) - 10) })} onInc={() => upd({ ...d, coins: (d.coins || 0) + 10 })} labelDec="−₹10" labelInc="+₹10" />
          </div>
        </Rows>
      </Card>
      <Card className="mt-3 flex flex-col gap-2.5 p-[18px]">
        <div className="flex items-center justify-between text-[1rem]">
          <span className="text-sub">{t('openingCash')}</span>
          {editOpen ? (
            <input autoFocus inputMode="numeric" aria-label={t('openingCash')} value={opening || ''} onChange={(e) => setOpening(Number(e.target.value.replace(/\D/g, '')) || 0)} onBlur={() => setEditOpen(false)} onKeyDown={(e) => e.key === 'Enter' && setEditOpen(false)}
              className="num h-10 w-28 rounded-full border-0 bg-paper px-3 text-right font-bold outline-none focus-visible:outline-3 focus-visible:outline-cash" />
          ) : <button type="button" onClick={() => setEditOpen(true)} className="num flex items-center gap-1.5 border-0 bg-transparent p-0 font-bold">{R(opening * 100)}<PencilSimple weight="bold" className="text-sub" /></button>}
        </div>
        <div className="flex justify-between text-[1rem]"><span className="text-sub">{L({ en: 'Cash in today', hi: 'आज नकद आया', hinglish: 'Aaj cash aaya' })}</span><span className="num font-bold text-cash-ink">+ {R(cashIn)}</span></div>
        <div className="flex justify-between text-[1rem]"><span className="text-sub">{L({ en: 'Cash paid out', hi: 'नकद दिया', hinglish: 'Cash diya' })}</span><span className="num font-bold">− {R(cashOut)}</span></div>
        <div className="flex justify-between text-[1rem]"><span className="text-sub">{L({ en: 'Cash should be', hi: 'कैश होना चाहिए', hinglish: 'Cash hona chahiye' })}</span><span className="num font-bold">{R(expected)}</span></div>
        <div className="flex justify-between text-[1rem]"><span className="text-sub">{L({ en: 'You counted', hi: 'आपने गिना', hinglish: 'Aapne gina' })}</span><span className="num font-bold">{R(counted)}</span></div>
        <div className="h-px bg-line" />
        <div className="flex items-center justify-between" aria-live="polite">
          <span className="text-[1.0625rem] font-bold">{!touched ? L({ en: 'Count to check', hi: 'गिनकर मिलाइए', hinglish: 'Ginkar milaiye' }) : diff === 0 ? L({ en: 'All matches', hi: 'सब मिल गया', hinglish: 'Sab mil gaya' }) : diff < 0 ? L({ en: 'Short by', hi: 'कम है', hinglish: 'Kam hai' }) : L({ en: 'Extra', hi: 'ज़्यादा है', hinglish: 'Zyada hai' })}</span>
          <span className="num text-[1.875rem] font-extrabold tracking-[-.035em] transition-colors" style={{ color: diffColor }}>{!touched ? '—' : diff === 0 ? <Check weight="bold" /> : R(Math.abs(diff))}</span>
        </div>
      </Card>
      <Card className="mt-3 flex items-center gap-3 p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-[14px] text-[1.125rem]" style={{ background: PM.upi.tint, color: PM.upi.fg }}><Scan weight="duotone" /></span>
        <span className="flex flex-1 flex-col leading-tight"><span className="text-[0.9375rem] font-semibold">{L({ en: 'UPI received today', hi: 'आज UPI में आया', hinglish: 'Aaj UPI mein aaya' })}</span><span className="text-[0.875rem] text-sub">{L({ en: 'Check it matches your UPI app', hi: 'अपने UPI ऐप से मिलाइए', hinglish: 'Apne UPI app se milaiye' })}</span></span>
        <span className="num text-[1.0625rem] font-bold">{R(upi)}</span>
      </Card>
      {suspect && (
        <div className="mx-4 mt-3 flex animate-in flex-col gap-2.5 rounded-[24px] bg-lime-soft px-[18px] py-4">
          <span className="flex items-center gap-1.5 text-[0.875rem] font-bold text-[#2B4A10]"><Lightbulb weight="duotone" />{L({ en: 'Maybe this is it', hi: 'शायद यह है', hinglish: 'Shayad yeh hai' })}</span>
          <span className="text-[0.9375rem] leading-snug">{L({ en: `At ${timeOf(suspect.created_at)}, ${R(suspect.amount_paise)}${suspect.items?.length ? ` for ${itemsLine(suspect.items, 1)}` : ''} was marked Cash. Was it UPI?`, hi: `${timeOf(suspect.created_at)} बजे ${R(suspect.amount_paise)} नकद लिखा गया। क्या वह UPI था?`, hinglish: `${timeOf(suspect.created_at)} baje ${R(suspect.amount_paise)} cash likha gaya. Kya woh UPI tha?` })}</span>
          <div className="flex gap-2">
            <button type="button" onClick={fix} className="h-11 rounded-full border-0 bg-forest px-[18px] text-[0.9375rem] font-semibold text-white">{L({ en: 'Yes, it was UPI', hi: 'हाँ, UPI था', hinglish: 'Haan, UPI tha' })}</button>
            <button type="button" onClick={() => setFixGone(true)} className="h-11 rounded-full border-0 bg-white px-[18px] text-[0.9375rem] font-semibold">{L({ en: 'No', hi: 'नहीं', hinglish: 'Nahi' })}</button>
          </div>
        </div>
      )}
      <div className="sticky bottom-[22px] z-[5] mx-4 mt-auto pt-6">
        <PrimaryButton className="h-[60px] w-full shadow-[0_14px_30px_-14px_rgba(15,59,43,.6)]" onClick={close} disabled={!touched}>
          {!touched || diff === 0 ? t('closeDay') : L({ en: `Close with ${R(Math.abs(diff))} ${diff < 0 ? 'short' : 'extra'}`, hi: `${R(Math.abs(diff))} ${diff < 0 ? 'कम' : 'ज़्यादा'} के साथ बंद करें`, hinglish: `${R(Math.abs(diff))} ${diff < 0 ? 'kam' : 'zyada'} ke saath band karein` })}<Check weight="bold" />
        </PrimaryButton>
      </div>
    </div>
  );
}

/** Close the day: count streak, kept on this phone. */
function streak() {
  const days = new Set(store.get('closedDays', []));
  let d = days.has(istToday()) ? istToday() : addDays(istToday(), -1); let n = 0;
  while (days.has(d)) { n += 1; d = addDays(d, -1); }
  return n;
}

export function DayClosed({ app }) {
  const { t, L, data } = app;
  const s = data.snapshot.today;
  const split = splitOf(data.todayTx);
  const rec = store.get('close.' + istToday(), null);
  const n = streak();
  const date = new Date().toLocaleDateString(app.lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
  const diffTxt = !rec ? '—' : rec.diff === 0 ? L({ en: 'None', hi: 'कोई नहीं', hinglish: 'Koi nahi' }) : `${rec.diff < 0 ? '−' : '+'}${R(Math.abs(rec.diff))}`;
  const summary = [`${app.shop || t('myShop')} · ${date}`, `${t('todaysSales')}: ${R(s.total_sales)}`, ...['cash', 'upi', 'udhaar'].map((k) => `${L(PM[k].l)}: ${R(split[k])}`), rec && `${L({ en: 'Cash difference', hi: 'कैश का अंतर', hinglish: 'Cash ka antar' })}: ${diffTxt}`, '— Munshi'].filter(Boolean).join('\n');
  return (
    <div className="night fixed inset-0 z-30 mx-auto flex max-w-[480px] animate-fade flex-col items-center overflow-y-auto pb-28">
      <div className="mt-[max(90px,12dvh)]"><CheckBurst bg="var(--color-lime)" ink="#0F3B2B" size={104} glow="0 0 70px rgba(197,242,122,.45)" /></div>
      <h1 className="m-0 mt-[26px] animate-in text-[1.875rem] font-extrabold tracking-[-.03em] [animation-delay:.3s]">{t('dayClosed')}</h1>
      <span className="animate-in text-[1rem] text-white/72 [animation-delay:.36s]">{date}</span>
      <dl className="m-0 mx-5 mt-[26px] flex animate-in flex-col gap-3 self-stretch rounded-[26px] bg-white/7 px-5 py-[18px] shadow-[inset_0_0_0_1px_rgba(255,255,255,.1)] [animation-delay:.44s]">
        <div className="flex items-baseline justify-between"><dt className="text-white/72">{L({ en: 'Total sales', hi: 'कुल बिक्री', hinglish: 'Kul bikri' })}</dt><dd className="num m-0 text-[1.75rem] font-extrabold tracking-[-.03em]">{R(s.total_sales)}</dd></div>
        {['cash', 'upi', 'udhaar'].map((k) => (
          <div key={k} className="flex justify-between text-[0.9375rem]"><dt className="flex items-center gap-2 text-white/72"><span className="size-2 rounded-full" style={{ background: PM[k].dot }} />{L(PM[k].l)}</dt><dd className="num m-0 font-bold">{R(split[k])}</dd></div>
        ))}
        <div className="h-px bg-white/12" />
        <div className="flex justify-between text-[0.9375rem]"><dt className="text-white/72">{L({ en: 'Cash difference', hi: 'कैश का अंतर', hinglish: 'Cash ka antar' })}</dt><dd className="num m-0 font-bold" style={{ color: rec && rec.diff !== 0 ? 'var(--color-udh-dot)' : 'var(--color-lime)' }}>{diffTxt}</dd></div>
      </dl>
      {n > 0 && <span className="mt-[18px] flex h-9 animate-in items-center gap-1.5 rounded-full bg-lime/14 px-3.5 text-[0.875rem] font-bold text-lime [animation-delay:.52s]"><Fire weight="fill" />{n > 1 ? L({ en: `${n} days in a row, books closed on time`, hi: `लगातार ${n} दिन, हिसाब समय पर बंद`, hinglish: `Lagataar ${n} din, hisaab time par band` }) : L({ en: 'First day closed. Keep it going!', hi: 'पहला दिन बंद। ऐसे ही चलाइए!', hinglish: 'Pehla din band. Aise hi chalaiye!' })}</span>}
      <div className="fixed inset-x-0 bottom-[max(22px,env(safe-area-inset-bottom))] mx-auto grid max-w-[480px] grid-cols-[60px_1fr] gap-2.5 px-4">
        <button type="button" aria-label={t('shareWA')} onClick={() => app.share(summary)} className="grid h-[60px] place-items-center rounded-full border-0 bg-white/10 text-[1.3125rem] text-white"><ShareNetwork weight="duotone" /></button>
        <PrimaryButton tone="lime" className="h-[60px]" onClick={() => app.go('home')}>{t('done')}</PrimaryButton>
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
  const [confirmReset, setConfirmReset] = useState(false);
  const engineLabel = { sarvam: 'Sarvam AI', browser: L({ en: 'Browser speech', hi: 'ब्राउज़र की आवाज़ पहचान', hinglish: 'Browser speech' }), none: L({ en: 'Not available, type instead', hi: 'उपलब्ध नहीं, लिखकर बताइए', hinglish: 'Available nahi, likhkar bataiye' }) }[engine];
  async function exportCsv() {
    try {
      const rows = await api('/api/transactions?limit=20000');
      const head = ['bill', 'date', 'time', 'type', 'amount', 'customer', 'supplier', 'items', 'rate', 'pay_by', 'category', 'mode', 'source', 'device', 'reversed'];
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = rows.map((x) => [x.bill_no ?? '', x.business_date, x.created_at, x.type, (x.amount_paise / 100).toFixed(2), x.customer_name, x.supplier,
        (x.items || []).map((i) => `${itemsLine([i], 1)}${i.amount != null ? ` ${i.amount}` : ''}`).join('; '), x.rate_paise != null ? (x.rate_paise / 100).toFixed(2) : '',
        x.due_date, x.category, x.payment_mode, x.source, x.device, x.reversed_by_id ? 'yes' : ''].map(esc).join(','));
      const url = URL.createObjectURL(new Blob(['﻿' + [head.join(','), ...lines].join('\n')], { type: 'text/csv' }));
      const a = document.createElement('a'); a.href = url; a.download = `munshi-${istToday()}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { app.showToast(e.message, true); }
  }
  async function reset() {
    if (!confirmReset) { setConfirmReset(true); return; }
    try { await api('/api/demo/reset', { method: 'POST', body: { sample: true } }); setConfirmReset(false); await app.refresh(); app.showToast(L({ en: 'Sample shop loaded again', hi: 'नमूना दुकान फिर से भर दी', hinglish: 'Sample dukaan phir se bhar di' })); } catch (e) { app.showToast(e.message, true); }
  }
  const Row = ({ icon: I, title, sub, right, onClick }) => {
    const As = onClick ? 'button' : 'div';
    return (
      <As type={onClick ? 'button' : undefined} onClick={onClick} className="flex w-full items-center gap-3 border-0 bg-transparent py-[13px] text-left">
        <span className="grid size-[38px] shrink-0 place-items-center rounded-xl bg-paper text-[1.0625rem] text-forest"><I weight="duotone" /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-snug"><span className="text-[1rem] font-semibold">{title}</span>{sub && <span className="text-[0.875rem] text-sub">{sub}</span>}</span>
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
    <div className="animate-in pb-6">
      <TopBar title={t('settings')} onBack={() => app.go('home')} back={t('close')} />
      <div className="mx-4 mt-4 flex items-center gap-3.5 rounded-[28px] bg-white p-[18px]">
        <span className="grid size-[60px] shrink-0 place-items-center rounded-[20px] bg-forest text-[1.375rem] font-extrabold text-lime">{initials(app.shop || t('myShop'))}</span>
        <label className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-[0.875rem] text-sub">{t('shopName')}</span>
          <input value={shop} onChange={(e) => setShop(e.target.value)} onBlur={saveShop} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} placeholder={t('myShop')}
            className="min-w-0 border-0 bg-transparent p-0 text-[1.25rem] font-extrabold tracking-[-.01em] outline-none" />
        </label>
        <PencilSimple weight="duotone" className="text-sub" aria-hidden="true" />
      </div>

      <SectionLabel>{L({ en: 'Shop', hi: 'दुकान', hinglish: 'Dukaan' })}</SectionLabel>
      <Card className="py-0.5"><Rows>
        <div className="flex items-center gap-3 py-[13px]">
          <span className="grid size-[38px] shrink-0 place-items-center rounded-xl bg-paper text-[1.0625rem] text-forest"><DeviceMobile weight="duotone" /></span>
          <label className="flex min-w-0 flex-1 flex-col leading-tight"><span className="text-[1rem] font-semibold">{t('deviceName')}</span>
            <input value={device} onChange={(e) => { setDevice(e.target.value); store.set('device', e.target.value.trim()); }} placeholder={deviceName()} className="min-w-0 border-0 bg-transparent p-0 text-[0.875rem] text-sub outline-none" /></label>
        </div>
        <div className="flex items-center gap-3 py-[13px]">
          <span className="grid size-[38px] shrink-0 place-items-center rounded-xl bg-paper text-[1.0625rem] text-forest"><QrCode weight="duotone" /></span>
          <label className="flex min-w-0 flex-1 flex-col leading-tight"><span className="text-[1rem] font-semibold">{L({ en: 'UPI ID for reminders', hi: 'याद दिलाने के लिए UPI ID', hinglish: 'Reminder ke liye UPI ID' })}</span>
            <input value={upi} onChange={(e) => setUpi(e.target.value)} onBlur={saveUpi} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} placeholder="dukaan@okaxis"
              inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={upiBad} aria-describedby="upi-help"
              className="min-w-0 border-0 bg-transparent p-0 text-[0.875rem] text-sub outline-none" />
            <span id="upi-help" className={`text-[0.8125rem] ${upiBad ? 'font-semibold text-udh-ink' : 'text-faint'}`}>{upiBad
              ? L({ en: 'Looks wrong. A UPI ID is like name@bank.', hi: 'सही नहीं लगता। UPI ID ऐसा होता है: name@bank', hinglish: 'Sahi nahi lagta. UPI ID aisa hota hai: name@bank' })
              : L({ en: 'Reminders get a link that opens any UPI app with the amount.', hi: 'रिमाइंडर में लिंक जुड़ेगा, जिससे ग्राहक सीधे UPI से चुका सके।', hinglish: 'Reminder mein link judega, grahak seedha UPI se chuka sake.' })}</span></label>
        </div>
        <Row icon={UsersThree} title={t('otherPhone')} sub={L({ en: 'One book with family or staff', hi: 'परिवार या स्टाफ़ के साथ एक ही बही', hinglish: 'Parivaar ya staff ke saath ek hi bahi' })} onClick={() => app.openSheet('otherPhone')} />
        <Row icon={Tag} title={L({ en: 'Customers and items', hi: 'ग्राहक और सामान', hinglish: 'Grahak aur samaan' })} sub={L({ en: `${app.data.customers.length} customers · ${app.data.products.length} items`, hi: `${app.data.customers.length} ग्राहक · ${app.data.products.length} सामान`, hinglish: `${app.data.customers.length} grahak · ${app.data.products.length} items` })} onClick={() => app.go('khata')} />
      </Rows></Card>

      <SectionLabel>{L({ en: 'App', hi: 'ऐप', hinglish: 'App' })}</SectionLabel>
      <Card className="py-0.5"><Rows>
        <div className="flex flex-col gap-2.5 py-[13px]">
          <span className="flex items-center gap-3"><span className="grid size-[38px] shrink-0 place-items-center rounded-xl bg-paper text-[1.0625rem] text-forest"><Translate weight="duotone" /></span><span className="text-[1rem] font-semibold">{t('language')}</span></span>
          <Segmented className="mx-0" value={app.lang} onChange={app.setLang} label={t('language')} options={LANGS.map((l) => [l.id, l.label])} />
        </div>
        <div className="flex flex-col gap-2.5 py-[13px]">
          <span className="flex items-center gap-3"><span className="grid size-[38px] shrink-0 place-items-center rounded-xl bg-paper text-[1.0625rem] text-forest"><Microphone weight="duotone" /></span><span className="flex flex-col gap-0.5 leading-snug"><span className="text-[1rem] font-semibold">{L({ en: 'Speaking language', hi: 'बोलने की भाषा', hinglish: 'Bolne ki bhasha', ta: 'பேசும் மொழி' })}</span><span className="text-[0.875rem] text-sub">{L({ en: 'Hindi includes Hinglish. Can differ from the screen.', hi: 'हिंदी में Hinglish भी। स्क्रीन से अलग हो सकती है।', hinglish: 'Hindi mein Hinglish bhi. Screen se alag ho sakti hai.' })}</span></span></span>
          <Segmented className="mx-0" value={app.speechLang} onChange={app.setSpeechLang} label={L({ en: 'Speaking language', hi: 'बोलने की भाषा', hinglish: 'Bolne ki bhasha', ta: 'பேசும் மொழி' })} options={SPEECH.map((x) => [x.id, L(x.label)])} />
        </div>
        <div className="flex flex-col gap-2.5 py-[13px]">
          <span className="flex items-center gap-3"><span className="grid size-[38px] shrink-0 place-items-center rounded-xl bg-paper text-[1.0625rem] text-forest"><HandTap weight="duotone" /></span><span className="flex flex-col leading-tight"><span className="text-[1rem] font-semibold">{t('modeQ')}</span><span className="text-[0.875rem] text-sub">{t('modeHint')}</span></span></span>
          <Segmented className="mx-0" value={app.mode} onChange={app.setMode} label={t('modeQ')} options={[['voice', t('voiceMode')], ['touch', t('touchMode')]]} />
        </div>
        <Row icon={StopCircle} title={L({ en: 'Tap again when done', hi: 'बोलकर दोबारा दबाएँ', hinglish: 'Bolkar dobara dabayein' })} sub={app.tapStop ? L({ en: 'Pauses never cut you off', hi: 'रुकने पर माइक बंद नहीं होगा', hinglish: 'Rukne par mic band nahi hoga' }) : L({ en: 'Munshi stops when you pause', hi: 'रुकते ही मुंशी लिख लेगा', hinglish: 'Rukte hi Munshi likh lega' })} right={<Switch checked={app.tapStop} onChange={() => app.setTapStop(!app.tapStop)} label={L({ en: 'Tap again when done', hi: 'बोलकर दोबारा दबाएँ', hinglish: 'Bolkar dobara dabayein' })} />} />
        <Row icon={Microphone} title={L({ en: 'Counter mode', hi: 'काउंटर मोड', hinglish: 'Counter mode' })} sub={L({ en: 'Mic stays on, one sale after another', hi: 'माइक चालू रहे, एक के बाद एक बिक्री', hinglish: 'Mic chalu rahe, ek ke baad ek sale' })} right={<Switch checked={app.counterOn} onChange={() => app.setCounter(!app.counterOn)} label={L({ en: 'Counter mode', hi: 'काउंटर मोड', hinglish: 'Counter mode' })} />} />
        <Row icon={SpeakerHigh} title={L({ en: 'Munshi speaks back', hi: 'मुंशी बोलकर बताए', hinglish: 'Munshi bolkar bataye' })} sub={L({ en: 'Hear what was saved', hi: 'क्या लिखा, सुनिए', hinglish: 'Kya likha, suniye' })} right={<Switch checked={!app.muted} onChange={() => app.toggleMute()} label={t('sound')} />} />
        <Row icon={TextAa} title={L({ en: 'Larger text', hi: 'बड़े अक्षर', hinglish: 'Bade akshar' })} right={<Switch checked={app.bigText} onChange={(v) => app.setBigText(v)} label={L({ en: 'Larger text', hi: 'बड़े अक्षर', hinglish: 'Bade akshar' })} />} />
      </Rows></Card>

      <SectionLabel>{t('yourData')}</SectionLabel>
      <Card className="py-0.5"><Rows>
        <Row icon={ShieldCheck} title={t('trust')} sub={t('dataS')} />
        <Row icon={DownloadSimple} title={t('exportBook')} sub={t('exportS')} onClick={exportCsv} />
        <Row icon={Flask} title={t('demo')} sub={L({ en: 'Tap a sentence instead of speaking', hi: 'बोलने की जगह वाक्य दबाइए', hinglish: 'Bolne ki jagah sentence dabaiye' })} onClick={() => app.openSheet('demo')} />
      </Rows></Card>

      <SectionLabel>{t('whatsLive')}</SectionLabel>
      <Card className="py-0.5"><Rows>
        <Row icon={Microphone} title={L({ en: 'Speech recognition', hi: 'आवाज़ पहचान', hinglish: 'Awaaz pehchaan' })} sub={engineLabel} />
        <Row icon={Broadcast} title="Sarvam AI" sub={!config ? '—' : config.speech?.sarvam ? L({ en: 'On', hi: 'चालू है', hinglish: 'Chalu hai', ta: 'இயக்கத்தில்' }) : L({ en: 'Off (no key), using phone speech', hi: 'बंद है (key नहीं), फ़ोन की आवाज़ चल रही है', hinglish: 'Band hai (key nahi), phone ki awaaz chal rahi hai', ta: 'அணைந்துள்ளது (key இல்லை)' })} />
        <Row icon={Lightbulb} title="Claude" sub={config?.llm?.message || '—'} />
      </Rows></Card>

      {config?.allow_reset && (
        <button type="button" onClick={reset} className={cx('mx-4 mt-4 flex h-14 w-[calc(100%-32px)] items-center justify-center gap-2 rounded-full border-0 text-[1rem] font-bold', confirmReset ? 'bg-udh text-white' : 'bg-udh-tint text-udh-ink')}>
          <ArrowCounterClockwise weight="bold" />{confirmReset ? L({ en: 'Tap again: all entries go, sample data comes back', hi: 'फिर दबाइए: सब एंट्री हटेंगी', hinglish: 'Phir dabaiye: sab entries hategi' }) : t('resetDemo')}
        </button>
      )}
      <div className="flex justify-center pt-[26px]"><Logo className="h-[18px] opacity-50" /></div>
    </div>
  );
}
