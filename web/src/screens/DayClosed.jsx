import { ShareNetwork, Fire } from '@phosphor-icons/react';
import { istToday } from '../lib.js';
import { PM, R, PrimaryButton, CheckBurst } from '../ui.jsx';
import { splitOf } from './shared.jsx';
import { closeOf, streak } from './dayClose.jsx';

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
