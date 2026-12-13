import { Microphone, PencilSimple, ArrowCounterClockwise } from '@phosphor-icons/react';
import { balanceText, billNo, editPayload } from '../lib.js';
import { KIND, kindOf, R, CheckBurst, PrimaryButton } from '../ui.jsx';

export function Done({ app, saved, onClose }) {
  const { t, L } = app;
  const last = saved[saved.length - 1];
  const x = last.saved;
  const reversal = last.p.type === 'reverse';
  const k = reversal ? 'rev' : x ? kindOf(x) : last.p.type === 'credit_sale' ? 'udhaar' : last.p.payment_mode === 'upi' ? 'upi' : 'cash';
  const meta = KIND[k];
  // Queued entries count too: they are written on this phone and will be sent.
  const total = saved.reduce((s, c) => s + (c.saved?.amount_paise ?? Math.round((c.p.amount || 0) * 100)), 0);
  const name = last.customerName || last.p.customer?.name;
  const label = reversal ? L({ en: 'Entry undone', hi: 'एंट्री वापस ली', hinglish: 'Entry wapas li' }) : saved.length > 1 ? L({ en: `${saved.length} entries saved`, hi: `${saved.length} एंट्री लिखीं`, hinglish: `${saved.length} entries likhi` })
    : k === 'udhaar' ? L({ en: `Added to ${name}'s khata`, hi: `${name} के खाते में जुड़ा`, hinglish: `${name} ke khate mein juda` })
      : k === 'got' ? L({ en: `Got back from ${name}`, hi: `${name} से वापस मिला`, hinglish: `${name} se wapas mila` })
        : k === 'cash' || k === 'upi' ? L({ en: 'Sale saved', hi: 'बिक्री लिख ली', hinglish: 'Sale likh li' }) : L({ en: 'Saved', hi: 'लिख लिया', hinglish: 'Likh liya' });
  const queuedOnly = saved.every((c) => c.state === 'queued');
  const stockLeft = last.stockLeft ? `${last.stockLeft.name.split(' (')[0]}: ${+Number(last.stockLeft.quantity).toFixed(2)} ${last.stockLeft.unit} ${L({ en: 'left', hi: 'बचा', hinglish: 'bacha' })}` : null;
  const metaLine = [x?.bill_no != null && `${t('bill')} ${billNo(x.bill_no)}`, (k === 'udhaar' || k === 'got') && last.afterBalance != null ? balanceText(t, last.afterBalance) : stockLeft, queuedOnly && t('queuedNote')].filter(Boolean).join(' · ');
  const glow = meta.tint || (reversal ? 'var(--color-well)' : 'var(--color-cash-tint)');
  const amount = reversal ? last.p.target?.amount_paise || 0 : saved.length > 1 ? total : x?.amount_paise ?? Math.round((last.p.amount || 0) * 100);
  const canUndo = saved.length === 1 && x && !x.reversed;
  return (
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-40 mx-auto flex max-w-[480px] animate-fade flex-col items-center"
      style={{ background: `radial-gradient(80% 50% at 50% 30%, ${glow}, rgba(243,244,240,0) 70%), var(--color-paper)` }}>
      <div className="mt-[max(120px,18dvh)]"><CheckBurst bg={meta.bg || (reversal ? 'var(--color-ink)' : 'var(--color-cash)')} /></div>
      <span className="mt-7 animate-in text-[1.0625rem] font-semibold text-sub [animation-delay:.3s]" aria-live="polite">{label}</span>
      <span className="num animate-in text-[3.75rem] leading-[1.05] font-extrabold tracking-[-.045em] [animation-delay:.38s]">{R(amount)}</span>
      {saved.length === 1 && (
        <span className="mt-2 flex h-[34px] animate-in items-center gap-1.5 rounded-full px-3.5 text-[0.9375rem] font-bold [animation-delay:.46s]" style={{ background: meta.tint, color: meta.fg }}>
          <meta.Icon weight="duotone" />{L(meta.l)}
        </span>
      )}
      {metaLine && <span className="mt-3.5 animate-in px-8 text-center text-[0.9375rem] text-sub [animation-delay:.5s]">{metaLine}</span>}
      {canUndo && (
        <div className="mt-5 flex animate-in gap-2 [animation-delay:.56s]">
          <button type="button" onClick={() => { app.undoSave(last); onClose(); }} className="flex h-11 items-center gap-1.5 rounded-full border-0 bg-white px-4 text-[0.9375rem] font-bold shadow-card"><ArrowCounterClockwise weight="bold" />{t('undo')}</button>
          <button type="button" onClick={() => { onClose(); app.openSheet(x.items?.length ? 'txn' : 'entry', x.items?.length ? x : editPayload(x)); }} className="flex h-11 items-center gap-1.5 rounded-full border-0 bg-white px-4 text-[0.9375rem] font-bold shadow-card"><PencilSimple weight="bold" />{t('edit')}</button>
        </div>
      )}
      <div className="absolute inset-x-4 bottom-[max(24px,env(safe-area-inset-bottom))] grid animate-in grid-cols-[1fr_1.4fr] gap-2.5 [animation-delay:.6s]">
        <PrimaryButton tone="white" className="h-[60px]" onClick={() => { onClose(); app.go('home'); }}>{L({ en: 'Home', hi: 'होम', hinglish: 'Home' })}</PrimaryButton>
        <PrimaryButton className="h-[60px]" onClick={() => { app.beginTurn(); app.onMic(); }}><Microphone weight="fill" />{L({ en: 'Next sale', hi: 'अगली बिक्री', hinglish: 'Agli sale' })}</PrimaryButton>
      </div>
    </div>
  );
}
