import { useEffect, useState } from 'react';
import { ArrowRight, Trash, PencilSimple } from '@phosphor-icons/react';
import { TYPE, CATEGORY } from '../i18n.js';
import { api, inr, istToday, addDays, shortDate, timeOf, itemsLine } from '../lib.js';
import { KIND, kindOf, payOf, live, R, cx, Card, Rows, SectionLabel, Avatar, Plate, ROW } from '../ui.jsx';

export const hourIST = (iso) => Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(iso ? new Date(iso) : new Date()));

// minutes since midnight in India, for 'by this time of day' comparisons
export const minIST = (iso) => { const [hh, mm] = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(iso ? new Date(iso) : new Date()).split(':').map(Number); return hh * 60 + mm; };

export const daysSince = (d) => (d ? Math.max(0, Math.round((Date.parse(istToday()) - Date.parse(d)) / 864e5)) : null);

export const name0 = (n = '') => n.split(' (')[0];

/** Entries from the last `days` days, fetched once per screen. */
export function useRecent(app, days = 30) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    const from = addDays(istToday(), -(days - 1));
    api(`/api/transactions?from=${from}&limit=20000`).then((r) => setRows(r.filter((x) => x.business_date >= from))).catch(() => setRows([]));
  }, [app.data.todayTx, days]);
  return rows;
}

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
export function splitOf(rows) {
  const s = { cash: 0, upi: 0, udhaar: 0, n: 0 };
  for (const x of rows) { const p = live(x) && payOf(x); if (p) { s[p] += x.amount_paise; s.n += 1; } }
  return s;
}

export const ArrowLeftIcon = () => <ArrowRight weight="bold" className="rotate-180" />;

/** A status group on Maal and Khata: dot, name, count, optional sum; the rows sit in one card below. */
/** One status group: a card whose heading carries the status colour, how many, and the group's total. Shared by Khata and Maal. */
export function StatusGroup({ tone, label, count, extra, children }) {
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
export const AGE_ON_RED = { new: 'var(--color-line-3)', amber: 'var(--color-st-amber)', red: 'var(--color-st-red)' };

// rows answer a press with a quiet tint, inset so the hairlines between them stay put
export const ROW_PRESS = '-mx-2 rounded-xl px-2 transition-colors active:bg-paper';

/** Status lights shared by stock and udhaar: red = act now, amber = keep an eye, green = all good. The words say it too. */
export const TONE = Object.fromEntries(['red', 'amber', 'green'].map((k) => [k, { ring: `var(--color-st-${k})`, ink: `var(--color-st-${k}-ink)`, tint: `var(--color-st-${k}-tint)` }]));

/** The top of a khata page, shared by customers and suppliers so both read the same way. */
export function PersonHero({ name, meta, label, amount, owe, mine }) {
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
export function PersonTools({ app, onEdit, onRemove }) {
  const { L } = app;
  const b = 'press flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full border-0 bg-white text-meta font-semibold shadow-card';
  return (
    <div className="mx-4 mt-2.5 flex gap-2">
      <button type="button" onClick={onEdit} className={cx(b, 'text-ink')}><PencilSimple weight="duotone" />{L({ en: 'Edit details', hi: 'जानकारी बदलें', hinglish: 'Details badlein' })}</button>
      {onRemove && <button type="button" onClick={onRemove} className={cx(b, 'max-w-[40%] text-udh-ink')}><Trash weight="duotone" />{L({ en: 'Remove', hi: 'हटाएँ', hinglish: 'Hatayein' })}</button>}
    </div>
  );
}

export const HisaabLabel = ({ app }) => <SectionLabel>{app.L({ en: 'History', hi: 'हिसाब', hinglish: 'Hisaab' })}</SectionLabel>;

export const pill = 'press flex h-12 items-center justify-center gap-1.5 rounded-full border-0 text-body font-semibold';

export const showPhoneNum = (p) => (p?.length === 12 ? `+91 ${p.slice(2, 7)} ${p.slice(7)}` : p || '');

const WEEKDAY = {
  hinglish: ['Ravivar', 'Somvar', 'Mangalvar', 'Budhvar', 'Guruvar', 'Shukravar', 'Shanivar'],
  hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  ta: ['ஞாயிறு', 'திங்கள்', 'செவ்வாய்', 'புதன்', 'வியாழன்', 'வெள்ளி', 'சனி'],
};

export const dayName = (L, ymd) => L(Object.fromEntries(Object.entries(WEEKDAY).map(([k, v]) => [k, v[new Date(`${ymd}T12:00:00Z`).getUTCDay()]])));

export const hourLabel = (h) => (h % 24 === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? `${h}a` : `${h - 12}p`);
