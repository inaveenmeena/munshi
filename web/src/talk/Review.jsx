import { X, Microphone, Info, ArrowsClockwise, Warning } from '@phosphor-icons/react';
import { tr } from '../i18n.js';
import { blockers } from '../saveSafety.js';
import { cx, Logo, PrimaryButton, CircleButton } from '../ui.jsx';
import { PayPanel } from './Payment.jsx';
import { Slip } from './Slip.jsx';
import { Answer } from './Answer.jsx';

export function Review({ app, onClose }) {
  const { t, L, talk } = app;
  const ask = talk.feed.find((f) => f.kind === 'card' && f.state === 'pending' && blockers(f.p).includes('mode'));
  return (
    <div role="dialog" aria-modal="true" aria-label="Munshi" className="fixed inset-0 z-40 mx-auto flex max-w-[480px] animate-fade flex-col bg-paper">
      <div className="flex items-center gap-2 px-4 pt-[max(16px,env(safe-area-inset-top))]">
        <h1 className="m-0 mr-auto min-w-0"><Logo className="h-5 max-w-full object-contain object-left" /></h1>
        <button type="button" onClick={app.onMic} className="flex h-11 shrink-0 items-center gap-1.5 rounded-full border-0 bg-white pr-4 pl-3 text-[0.9375rem] font-semibold shadow-card"><Microphone weight="fill" className="text-[1.0625rem]" />{L({ en: 'Say again', hi: 'फिर बोलें', hinglish: 'Phir bolein' })}</button>
        <CircleButton label={t('close')} onClick={onClose}><X weight="bold" /></CircleButton>
      </div>
      <div className={cx('flex-1 overflow-y-auto pt-[18px]', ask ? 'pb-[260px]' : 'pb-28')}>
        {talk.line && !ask && !talk.feed.some(f => f.kind === 'answer' && f.answer.text === talk.line) && <p className="m-0 px-6 pb-3 text-[1.375rem] leading-tight font-bold tracking-[-.02em] text-pretty" aria-live="polite">{tr(app.talk.line, app.lang)}</p>}
        <div className="flex flex-col gap-3">
          {talk.feed.map((f) => {
            if (f.kind === 'user') return <Said key={f.id} f={f} app={app} />;
            if (f.kind === 'card') return <Slip key={f.id} c={f} app={app} />;
            if (f.kind === 'answer') return <Answer key={f.id} item={f} app={app} />;
            if (f.text === talk.line && !f.retry) return null;
            return (
              <div key={f.id} className={cx('mx-4 flex items-center gap-2.5 rounded-[22px] px-4 py-3 text-[0.9375rem] font-semibold', f.error ? 'bg-err-tint text-err' : 'bg-white')}>
                {f.error ? <Warning weight="duotone" className="shrink-0 text-[1.125rem]" /> : <Info weight="duotone" className="shrink-0 text-[1.125rem]" />}
                <span className="flex-1">{L(f.text)}</span>
                {f.retry && <button type="button" onClick={() => app.handleUtterance(f.retry.text, f.retry.source)} className="flex h-10 items-center gap-1 rounded-full border-0 bg-white px-3 text-[0.875rem] font-bold"><ArrowsClockwise weight="bold" />{t('retry')}</button>}
              </div>
            );
          })}
        </div>
      </div>
      {ask ? <PayPanel c={ask} app={app} /> : (
        <div className="absolute inset-x-0 bottom-0 grid grid-cols-[1fr_1.4fr] gap-2.5 bg-[linear-gradient(180deg,rgba(243,244,240,0),#F3F4F0_35%)] px-4 pt-8 pb-[max(20px,env(safe-area-inset-bottom))]">
          <PrimaryButton tone="white" onClick={onClose}>{t('done')}</PrimaryButton>
          <PrimaryButton onClick={app.onMic}><Microphone weight="fill" />{L({ en: 'Next sale', hi: 'अगली बिक्री', hinglish: 'Agli sale' })}</PrimaryButton>
        </div>
      )}
    </div>
  );
}

function Said({ f, app }) {
  const { t, L } = app;
  const src = f.source === 'demo' ? t('demoLabel') : f.source === 'typed' ? t('typedLabel') : L({ en: 'Voice', hi: 'आवाज़', hinglish: 'Awaaz', ta: 'குரல்' });
  return (
    <div className="mx-4 flex flex-col gap-0.5 rounded-[22px] bg-well/70 px-4 py-3">
      <span className="text-[0.875rem] font-semibold text-sub">{t('heard')} · {src}</span>
      <span className="text-[1.0625rem] font-semibold">“{f.text}”</span>
    </div>
  );
}
