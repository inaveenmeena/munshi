import { useState } from 'react';
import { MagnifyingGlass, Plus, WhatsappLogo, UserPlus } from '@phosphor-icons/react';
import { R, cx, PageTitle, BigMoney, Avatar, Field, Empty } from '../ui.jsx';
import { redAfter, ageStatus, sendReminder, remindAfter, dueReminder } from './reminders.jsx';
import { StatusGroup, AGE_ON_RED, ROW_PRESS, TONE } from './shared.jsx';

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
                  <span className="[overflow-wrap:anywhere] text-row font-semibold">{c.name}</span>
                  {(c.note || (g === 'square' && st.m)) && <span className="[overflow-wrap:anywhere] text-meta text-sub">{c.note || st.m}</span>}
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
