// The voice screen. Three moments, one overlay:
//   listening  dark green, the orb, live words           (design: LISTEN)
//   review     light, slips; Munshi asks only what is unclear (design: REVIEW + PAY, UDHAAR PICK)
//   done       the saved sale, big, with Undo and Next sale    (design: DONE)
import { useState } from 'react';
import { X, Microphone, ArrowRight, Keyboard, PaperPlaneRight, SpeakerHigh, CaretRight, Info, ArrowsClockwise, Warning, UserPlus, MagnifyingGlass, Check, PencilSimple, ArrowCounterClockwise, Question } from '@phosphor-icons/react';
import { TYPE, CATEGORY, tr } from './i18n.js';
import { inr, inrR, istToday, shortDate, billNo, editPayload } from './lib.js';
import { blockers, dropIssues } from './App.jsx';
import { PM, KIND, kindOf, R, cx, Logo, Bars, Orb, CheckBurst, Avatar, PrimaryButton, CircleButton } from './ui.jsx';

const ENTRY_TYPES = ['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase'];

export function Talk({ app }) {
  const { t, L, talk, closeTalk } = app;
  const [typing, setTyping] = useState(false);
  const feed = talk.feed;
  const cards = feed.filter((f) => f.kind === 'card');
  const listening = app.mic === 'listening';
  const busy = app.mic === 'processing' || cards.some((c) => c.state === 'saving');
  const unresolved = cards.some((c) => ['pending', 'failed', 'saving'].includes(c.state));
  const saved = cards.filter((c) => c.state === 'saved' || c.state === 'queued');
  const talkItems = feed.filter((f) => f.kind === 'answer' || f.kind === 'bot');
  const close = () => closeTalk(); // closeTalk also drops anything still being heard

  // Done: everything said was written, nothing to ask, nothing to read out.
  if (!listening && !busy && !unresolved && saved.length && !talkItems.length) return <Done app={app} saved={saved} onClose={close} />;
  // Mic blocked or no speech engine: stay on the listening screen, open for typing, with the reason.
  const onlyErrors = feed.length > 0 && feed.every((f) => f.kind === 'bot' && f.error && !f.retry);
  // Dark listening screen while hearing / thinking, and before anything was said.
  if (listening || busy || onlyErrors || !feed.some((f) => f.kind !== 'user')) return <Listening app={app} typing={typing || onlyErrors} setTyping={setTyping} onClose={close} busy={busy} note={onlyErrors ? L(feed[feed.length - 1].text) : null} />;
  return <Review app={app} onClose={close} />;
}

// ------------------------------------------------------------------ listening
function Listening({ app, typing, setTyping, onClose, busy, note }) {
  const { t, L } = app;
  const [text, setText] = useState('');
  const listening = app.mic === 'listening';
  const last = [...app.talk.feed].reverse().find((f) => f.kind === 'user');
  const words = listening ? app.live : last?.text || '';
  const label = listening ? t('listening').replace('…', '') : busy ? t('writing') : L({ en: 'Tap the mic and say the sale', hi: 'माइक दबाइए और बिक्री बोलिए', hinglish: 'Mic dabaiye aur sale boliye' });
  const send = () => { if (text.trim()) { app.handleUtterance(text.trim(), 'typed'); setText(''); setTyping(false); } };
  return (
    <div role="dialog" aria-modal="true" aria-label="Munshi" className="night fixed inset-0 z-40 mx-auto flex max-w-[480px] animate-fade flex-col">
      <div className="flex items-center justify-between px-5 pt-[max(16px,env(safe-area-inset-top))]">
        <CircleButton dark label={t('close')} onClick={onClose}><X weight="bold" /></CircleButton>
        <Logo white className="h-5 animate-in" />
        <span className="w-11" />
      </div>
      <div className="flex flex-col items-center gap-3 pt-[22px]">
        <button type="button" onClick={app.onMic} aria-label={listening ? t('stop') : t('tapToSpeak')} className="rounded-full border-0 bg-transparent p-0">
          <Orb on={listening || busy}><Bars live={listening} color="var(--color-lime)" /></Orb>
        </button>
        <span className="flex items-center gap-1.5 text-[0.9375rem] font-semibold tracking-[.02em] text-lime" aria-live="polite">
          {(listening || busy) && <span className="size-1.5 rounded-full bg-lime" style={{ animation: 'm-blink 1.2s infinite' }} />}{label}
        </span>
      </div>
      <p className="m-0 min-h-[100px] px-7 pt-4 text-center text-[1.5rem] leading-[1.35] font-semibold tracking-[-.01em] text-pretty" aria-live="polite">
        {words ? `“${words}”` : <span className="text-white/45">{L({ en: '“2 kilo cheeni, 1 Maggi, UPI”', hi: '“2 किलो चीनी, 1 मैगी, UPI”', hinglish: '“2 kilo cheeni, 1 Maggi, UPI”' })}</span>}
        {listening && <span className="ml-1 inline-block h-[26px] w-0.5 bg-lime align-[-4px]" style={{ animation: 'm-blink 1s infinite' }} />}
      </p>
      <div className="absolute inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] flex flex-col gap-2.5 rounded-[36px] bg-white px-[18px] pt-4 pb-4 text-ink shadow-[0_-10px_40px_rgba(0,0,0,.25)]">
        {note && <p role="alert" className="m-0 flex items-start gap-2 rounded-[18px] bg-udh-tint px-3.5 py-2.5 text-[0.875rem] font-semibold text-udh-deep"><Warning weight="duotone" className="mt-0.5 shrink-0" />{note}</p>}
        {typing ? (
          <div className="flex items-center gap-2">
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder={t('typeInstead')} aria-label={t('typeInstead')} enterKeyHint="send"
              className="h-[52px] min-w-0 flex-1 rounded-full border-0 bg-paper px-[18px] text-[1rem] outline-none focus-visible:outline-3 focus-visible:outline-cash" />
            <button type="button" onClick={send} aria-label={t('send')} className="grid size-[52px] shrink-0 place-items-center rounded-full border-0 bg-forest text-[1.25rem] text-lime"><PaperPlaneRight weight="fill" /></button>
          </div>
        ) : (
          <div className="flex items-center justify-between px-0.5 pt-1">
            <span className="text-[0.875rem] font-semibold text-sub">{L({ en: 'Say items, amounts and how they paid', hi: 'सामान, रकम और भुगतान बोलिए', hinglish: 'Samaan, amount aur payment boliye' })}</span>
            <button type="button" onClick={() => { if (listening) app.onMic(); setTyping(true); }} className="flex h-11 items-center gap-1.5 rounded-full border-0 bg-paper px-3.5 text-[0.875rem] font-semibold"><Keyboard weight="duotone" />{L({ en: 'Type', hi: 'लिखें', hinglish: 'Likhein' })}</button>
          </div>
        )}
        <PrimaryButton onClick={app.onMic} disabled={busy} className="w-full">
          {listening ? <>{L({ en: "I'm done", hi: 'हो गया', hinglish: 'Ho gaya' })}<ArrowRight weight="bold" /></> : <><Microphone weight="fill" />{t('tapToSpeak')}</>}
        </PrimaryButton>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ review
function Review({ app, onClose }) {
  const { t, L, talk } = app;
  const ask = talk.feed.find((f) => f.kind === 'card' && f.state === 'pending' && blockers(f.p).includes('mode'));
  return (
    <div role="dialog" aria-modal="true" aria-label="Munshi" className="fixed inset-0 z-40 mx-auto flex max-w-[480px] animate-fade flex-col bg-paper">
      <div className="flex items-center justify-between gap-2 px-5 pt-[max(16px,env(safe-area-inset-top))]">
        <button type="button" onClick={app.onMic} className="flex h-11 items-center gap-1.5 rounded-full border-0 bg-white pr-4 pl-3 text-[0.9375rem] font-semibold shadow-card"><Microphone weight="fill" className="text-[1.0625rem]" />{L({ en: 'Say again', hi: 'फिर बोलें', hinglish: 'Phir bolein' })}</button>
        <h1 className="m-0 text-[1.0625rem] font-bold">Munshi</h1>
        <CircleButton label={t('close')} onClick={onClose}><X weight="bold" /></CircleButton>
      </div>
      <div className={cx('flex-1 overflow-y-auto pt-[18px]', ask ? 'pb-[260px]' : 'pb-28')}>
        {app.talk.line && <p className="m-0 px-6 pb-3 text-[1.375rem] leading-tight font-bold tracking-[-.02em] text-pretty" aria-live="polite">{tr(app.talk.line, app.lang)}</p>}
        <div className="flex flex-col gap-3">
          {talk.feed.map((f) => {
            if (f.kind === 'user') return <Said key={f.id} f={f} app={app} />;
            if (f.kind === 'card') return <Slip key={f.id} c={f} app={app} />;
            if (f.kind === 'answer') return <Answer key={f.id} item={f} app={app} />;
            if (f.text === talk.line && !f.retry) return null;
            return (
              <div key={f.id} className={cx('mx-4 flex items-center gap-2.5 rounded-[22px] px-4 py-3 text-[0.9375rem] font-semibold', f.error ? 'bg-udh-tint text-udh-deep' : 'bg-white')}>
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
      <span className="text-[0.8125rem] font-semibold text-sub">{t('heard')} · {src}</span>
      <span className="text-[1.0625rem] font-semibold">“{f.text}”</span>
    </div>
  );
}

/** "How did they pay?" — the three big buttons from the design, when the mode was not said. */
function PayPanel({ c, app }) {
  const { L } = app;
  const p = c.p;
  const set = (fn) => { fn(); app.bump(); app.resolved(c); };
  const pick = (k) => set(() => {
    dropIssues(p, 'mode');
    if (k === 'udhaar') { p.type = 'credit_sale'; p.payment_mode = 'credit'; if (!p.customer || p.customer.status === 'none') p.customer = { status: 'missing' }; } else { p.type = 'cash_sale'; p.payment_mode = k; }
  });
  return (
    <div className="absolute inset-x-0 bottom-0 flex animate-sheet flex-col gap-3.5 rounded-t-[34px] bg-white px-[18px] pt-3.5 pb-[max(24px,env(safe-area-inset-bottom))] shadow-sheet">
      <span className="h-1 w-[38px] self-center rounded-sm bg-line-2" aria-hidden="true" />
      <div className="flex items-end justify-between">
        <span className="text-[0.875rem] font-semibold text-sub">{L({ en: 'Total', hi: 'कुल', hinglish: 'Total' })}</span>
        <span className="num text-[2.5rem] leading-none font-extrabold tracking-[-.04em]">{p.amount > 0 ? inrR(p.amount) : '—'}</span>
      </div>
      <span className="text-[0.875rem] font-semibold">{L({ en: 'How did they pay?', hi: 'पैसे कैसे दिए?', hinglish: 'Paise kaise diye?' })}</span>
      <div className="grid grid-cols-3 gap-2">
        {['cash', 'upi', 'udhaar'].map((k) => <PayButton key={k} k={k} app={app} onClick={() => pick(k)} />)}
      </div>
    </div>
  );
}
export function PayButton({ k, app, onClick, on }) {
  const m = PM[k]; const I = m.Icon;
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className="press press-lg flex h-[92px] flex-col items-center justify-center gap-1.5 rounded-[24px] border-0"
      style={{ background: m.tint, color: m.fg, boxShadow: on ? `inset 0 0 0 2px ${m.bg}` : 'none' }}>
      <span className="grid size-10 place-items-center rounded-full text-[1.1875rem] text-white" style={{ background: m.bg, boxShadow: `0 6px 14px -6px ${m.bg}` }}><I weight="duotone" /></span>
      <span className="text-[1rem] font-bold">{app.L(m.l)}</span>
    </button>
  );
}

// ------------------------------------------------------------------ the slip
/** What will be (or was) written. Asks right on the slip, and saves itself once nothing is missing. */
function Slip({ c, app }) {
  const { t, L, data, save, bump } = app;
  const p = c.p;
  const blk = blockers(p);
  const open = c.state === 'pending' || c.state === 'failed';
  const isStock = p.type === 'stock_set' || p.type === 'stock_add';
  const a = p.amount > 0 ? Math.round(p.amount * 100) : null;
  const set = (fn) => { fn(); bump(); app.resolved(c); };
  const k = p.type === 'reverse' ? 'rev' : p.type === 'cash_sale' ? (p.payment_mode === 'upi' ? 'upi' : 'cash') : kindOf({ type: p.type || 'reversal' });
  const meta = p.type || p.type === 'reverse' ? KIND[k] : { ...KIND.rev, Icon: Question, tint: 'var(--color-udh-tint)', fg: 'var(--color-udh-ink)' };

  const issues = open ? (p.issues || []) : [];
  const missing = open ? blk.filter((f) => !(p.issues || []).some((i) => i.field === f && i.blocking)) : [];
  const asks = [...issues.filter((i) => i.blocking && i.field !== 'mode'), ...missing.filter((f) => f === 'amount' || f === 'customer').map((f) => ({ field: f, blocking: true, message: f === 'amount' ? { hi: 'कितने रुपये?', hinglish: 'Kitne rupaye?', en: 'How much?' } : { hi: 'किसके खाते में?', hinglish: 'Kiske khate mein?', en: 'Whose khata?' } }))];
  const notes = issues.filter((i) => !i.blocking && i.code !== 'ai');
  const pickMatched = (x) => ({ status: 'matched', id: x.id, name: x.name, note: x.note, balance_paise: x.balance_paise });

  const title = p.type === 'reverse' ? L(TYPE.reverse) : isStock ? L(TYPE[p.type]) : p.type ? L(meta.l) : L(TYPE.null);
  const who = p.customer && ['matched', 'new'].includes(p.customer.status) ? p.customer.name : p.supplier || null;
  let effect = null;
  if (p.type === 'credit_sale' && a && p.customer?.status === 'matched') effect = `${L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' })} ${inr(p.customer.balance_paise ?? 0)} → ${inr(c.afterBalance ?? (p.customer.balance_paise ?? 0) + a)}`;
  else if (p.type === 'collection' && a && p.customer?.status === 'matched' && p.customer.balance_paise != null) effect = `${L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' })} ${inr(p.customer.balance_paise)} → ${inr(c.afterBalance ?? p.customer.balance_paise - a)}`;
  else if (p.type === 'expense' && a) effect = L(CATEGORY[p.category] || CATEGORY.other);
  else if (isStock && p.product) effect = `${p.product.name.split(' (')[0]}: ${p.product.quantity_now ?? '?'} → ${c.state === 'saved' ? c.stockAfter : p.type === 'stock_set' ? p.quantity : (p.product.quantity_now ?? 0) + (p.quantity ?? 0)} ${p.unit || p.product.unit}`;
  else if (p.type === 'reverse') effect = L({ en: 'The original stays in the record', hi: 'मूल एंट्री रिकॉर्ड में रहेगी', hinglish: 'Original entry record mein rahegi' });

  return (
    <div className={cx('mx-4 flex animate-in flex-col gap-3 rounded-[28px] bg-white px-4 py-3.5 shadow-card', c.state === 'cancelled' && 'opacity-50')}>
      <div className="flex items-center gap-3">
        <span className="grid size-[42px] shrink-0 place-items-center rounded-[15px] text-[1.125rem]" style={{ background: meta.tint, color: meta.fg }} aria-hidden="true"><meta.Icon weight="duotone" /></span>
        <div className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-[1.0625rem] font-bold">{title}{who ? ` · ${who}` : ''}</span>
          <span className="text-[0.8125rem] text-sub">{[c.saved?.bill_no != null && billNo(c.saved.bill_no), p.business_date && p.business_date !== istToday() ? shortDate(p.business_date) : t('today'), effect].filter(Boolean).join(' · ')}</span>
        </div>
        <span className="num text-[1.25rem] font-extrabold tracking-[-.02em]" style={{ color: a || isStock ? meta.amt : 'var(--color-udh-ink)' }}>
          {isStock ? `${p.quantity ?? '?'} ${p.unit || p.product?.unit || ''}` : a ? inr(a) : p.type === 'reverse' ? inr(p.target.amount_paise) : '?'}
        </span>
      </div>

      {p.items?.length > 0 && (
        <div className="rounded-[20px] bg-chip px-3.5 py-1 [&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line-2">
          {p.items.map((i, n) => {
            const amt = i.amount_paise ?? (i.amount != null ? Math.round(i.amount * 100) : null);
            return (
              <div key={n} className="flex justify-between gap-3 py-2.5 text-[0.9375rem]">
                <span className="font-semibold">{(i.name || i.product?.name || '').split(' (')[0]}{i.quantity != null && <span className="font-medium text-sub"> · {+Number(i.quantity).toFixed(2)} {i.unit || ''}</span>}</span>
                <span className="num font-bold" style={{ color: amt == null ? 'var(--color-udh-ink)' : undefined }}>{amt != null ? inr(amt) : L({ en: 'price?', hi: 'दाम?', hinglish: 'daam?' })}</span>
              </div>
            );
          })}
        </div>
      )}

      {asks.map((i, n) => (
        <div key={n} className="flex flex-col gap-2 rounded-[18px] bg-[#FFF4EE] p-3">
          <span className="text-[0.875rem] font-semibold text-udh-deep">{L(i.message)}</span>
          {i.field === 'customer' ? <CustomerPick app={app} p={p} onPick={(x) => set(() => { p.customer = x.id ? pickMatched(x) : { status: 'new', name: x.name }; dropIssues(p, 'customer'); })} />
            : i.field === 'amount' ? (
              <>
                {i.options?.length > 0 && <div className="flex gap-1.5">{i.options.map((v) => <Chip key={v} onClick={() => set(() => { p.amount = v; dropIssues(p, 'amount'); })}>{inrR(v)}</Chip>)}</div>}
                <Ask label={t('amount')} prefix="₹" inputMode="decimal" onSubmit={(v) => { const x = Number(v); if (x > 0) set(() => { p.amount = x; dropIssues(p, 'amount'); }); }} />
              </>
            ) : i.field === 'type' ? (
              <div className="flex flex-wrap gap-1.5">{ENTRY_TYPES.map((ty) => <Chip key={ty} onClick={() => set(() => { p.type = ty; dropIssues(p, 'type'); if ((ty === 'credit_sale' || ty === 'collection') && (!p.customer || p.customer.status === 'none')) p.customer = { status: 'missing' }; })}>{L(TYPE[ty])}</Chip>)}</div>
            ) : i.field === 'quantity' ? (
              <Ask label="Quantity" inputMode="decimal" onSubmit={(v) => set(() => { p.quantity = Number(v); dropIssues(p, 'quantity'); })} />
            ) : null}
        </div>
      ))}
      {notes.map((i, n) => <p key={n} className="m-0 flex gap-1.5 text-[0.8125rem] text-sub"><Info weight="duotone" className="mt-0.5 shrink-0" />{L(i.message)}</p>)}

      {c.state === 'failed' && <p role="alert" className="m-0 flex items-center gap-1.5 text-[0.875rem] font-semibold text-udh-ink"><Warning weight="bold" />{c.error || t('failed')}</p>}
      {open && (
        <div className="flex gap-2">
          {(c.state === 'failed' || !blk.length) && <PrimaryButton className="h-12 flex-1 text-[1rem]" onClick={() => save(c.id)}>{c.state === 'failed' ? <><ArrowsClockwise weight="bold" />{t('retry')}</> : <><Check weight="bold" />{t('save')}</>}</PrimaryButton>}
          {blk.length > 0 && c.state !== 'failed' && <span className="flex-1 self-center text-[0.8125rem] text-sub">{L({ en: 'Answer above and it saves itself.', hi: 'ऊपर जवाब दीजिए, एंट्री अपने आप लिख जाएगी।', hinglish: 'Upar jawaab dijiye, entry apne aap likh jayegi.' })}</span>}
          {p.type !== 'reverse' && <SmallButton label={t('edit')} onClick={() => app.openSheet('entry', { type: p.type || 'cash_sale', amount: p.amount, mode: p.payment_mode, customerId: p.customer?.status === 'matched' ? p.customer.id : '', newName: p.customer?.status === 'new' ? p.customer.name : '', category: p.category, date: p.business_date, replaces: c })}><PencilSimple weight="bold" /></SmallButton>}
          <SmallButton label={t('cancel')} onClick={() => set(() => { c.state = 'cancelled'; })}><X weight="bold" /></SmallButton>
        </div>
      )}
      {c.state === 'saving' && <span className="text-[0.875rem] font-semibold text-sub">{t('saving')}</span>}
      {c.state === 'queued' && <span className="flex items-center gap-1.5 text-[0.875rem] font-semibold text-warn-ink"><ArrowsClockwise weight="bold" />{t('queuedNote')}</span>}
      {c.state === 'cancelled' && <span className="text-[0.875rem] text-sub">{t('cancelled')}</span>}
      {c.state === 'saved' && (
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[0.875rem] font-bold text-cash-ink"><Check weight="bold" />{t('saved')}</span>
          {c.saved && !c.saved.reversed && <button type="button" onClick={() => { c.saved.reversed = true; app.queueReverse({ ...c.saved, customer_name: c.customerName }); }} className="flex h-10 items-center gap-1 rounded-full border-0 bg-paper px-3.5 text-[0.875rem] font-bold"><ArrowCounterClockwise weight="bold" />{t('undo')}</button>}
        </div>
      )}
    </div>
  );
}

const Chip = ({ children, onClick }) => (
  <button type="button" onClick={onClick} className="press h-11 flex-1 rounded-full border-0 bg-white px-3.5 text-[1rem] font-bold whitespace-nowrap shadow-[inset_0_0_0_1.5px_#FFD3C2]">{children}</button>
);
const SmallButton = ({ label, onClick, children }) => (
  <button type="button" aria-label={label} onClick={onClick} className="grid size-12 shrink-0 place-items-center rounded-full border-0 bg-paper text-[1.125rem]">{children}</button>
);

function Ask({ label, prefix, inputMode, onSubmit }) {
  const [v, setV] = useState('');
  const go = () => { if (v.trim()) onSubmit(v.trim()); };
  return (
    <div className="flex gap-2">
      <label className="flex h-12 min-w-0 flex-1 items-center gap-1 rounded-full bg-white px-4 focus-within:outline-3 focus-within:outline-cash">
        {prefix && <span className="font-bold text-sub">{prefix}</span>}
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} inputMode={inputMode} aria-label={label} placeholder={label} className="min-w-0 flex-1 border-0 bg-transparent text-[1rem] outline-none" />
      </label>
      <button type="button" onClick={go} className="h-12 rounded-full border-0 bg-forest px-5 text-[1rem] font-bold text-lime">OK</button>
    </div>
  );
}

/** "Whose khata?": the ambiguous matches first, then the regulars, or a new name. */
function CustomerPick({ app, p, onPick }) {
  const { L, data } = app;
  const [q, setQ] = useState('');
  const cands = p.customer?.status === 'ambiguous' ? p.customer.candidates.map((c) => ({ ...c, balance_paise: data.customers.find((x) => x.id === c.id)?.balance_paise ?? 0 })) : [];
  const ql = q.trim().toLowerCase();
  const list = (cands.length && !ql ? cands : data.customers.filter((c) => !ql || c.name.toLowerCase().includes(ql) || (c.aliases || []).some((a) => a.toLowerCase().includes(ql)))).slice(0, 5);
  const exact = data.customers.some((c) => c.name.toLowerCase() === ql);
  return (
    <div className="flex flex-col gap-2">
      <label className="flex h-12 items-center gap-2 rounded-full bg-white px-4 text-sub focus-within:outline-3 focus-within:outline-cash">
        <MagnifyingGlass weight="bold" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L({ en: 'Type a name', hi: 'नाम लिखें', hinglish: 'Naam likhein' })} aria-label={L({ en: 'Customer name', hi: 'ग्राहक का नाम', hinglish: 'Grahak ka naam' })} className="min-w-0 flex-1 border-0 bg-transparent text-[1rem] text-ink outline-none" />
      </label>
      <div className="rounded-[20px] bg-white px-3 [&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line">
        {list.map((c) => (
          <button key={c.id} type="button" onClick={() => onPick(c)} className="flex w-full items-center gap-3 border-0 bg-transparent py-2.5 text-left">
            <Avatar name={c.name} size={40} />
            <span className="flex min-w-0 flex-1 flex-col leading-tight"><span className="text-[1rem] font-semibold">{c.name}{c.note ? ` · ${c.note}` : ''}</span><span className="text-[0.8125rem] text-sub">{L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' })} {inr(c.balance_paise)}</span></span>
            <CaretRight weight="bold" className="text-faint" />
          </button>
        ))}
        {ql.length > 1 && !exact && (
          <button type="button" onClick={() => onPick({ name: q.trim() })} className="flex w-full items-center gap-3 border-0 bg-transparent py-3 text-left text-[1rem] font-semibold">
            <span className="grid size-10 place-items-center rounded-full bg-paper text-[1.125rem]"><UserPlus weight="duotone" /></span>
            {L({ en: 'New customer', hi: 'नया ग्राहक', hinglish: 'Naya grahak' })}: {q.trim()}
          </button>
        )}
      </div>
    </div>
  );
}

function Answer({ item, app }) {
  const { t, L } = app;
  const a = item.answer;
  const debtors = (a.intent === 'debtors_list' || a.intent === 'top_debtor') ? a.data?.debtors || [] : [];
  return (
    <div className="mx-4 flex animate-in flex-col gap-3 rounded-[28px] bg-white px-4 py-4 shadow-card">
      <p className="m-0 text-[1.125rem] leading-snug font-semibold text-pretty">{L(a.text)}</p>
      {(a.needs === 'customer' || a.suggestions?.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {a.needs === 'customer' && a.data.candidates.map((c) => <button key={c.id} type="button" onClick={() => { app.closeTalk(); app.go('customer', { id: c.id }); }} className="h-10 rounded-full border-0 bg-paper px-4 text-[0.9375rem] font-semibold">{c.name}{c.note ? ` · ${c.note}` : ''}</button>)}
          {a.suggestions?.map((q) => <button key={q} type="button" onClick={() => app.handleUtterance(q, 'typed')} className="h-10 rounded-full border-0 bg-lime-soft px-4 text-[0.9375rem] font-semibold text-forest">{q}</button>)}
        </div>
      )}
      {debtors.length > 0 && (
        <div className="rounded-[20px] bg-chip px-3 [&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line-2">
          {debtors.slice(0, 5).map((c) => (
            <button key={c.id} type="button" onClick={() => { app.closeTalk(); app.go('customer', { id: c.id }); }} className="flex w-full items-center gap-3 border-0 bg-transparent py-2.5 text-left">
              <Avatar name={c.name} size={36} /><span className="flex-1 text-[0.9375rem] font-semibold">{c.name}</span><span className="num text-[0.9375rem] font-bold text-udh-ink">{inr(c.balance_paise)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[0.8125rem] text-sub">{a.intent !== 'unknown_question' && a.intent !== 'not_tracked' ? `${t('fromRecords')}${item.engine?.startsWith('claude') ? ' · AI' : ''}` : ''}</span>
        <button type="button" onClick={() => app.speak(a.text, { force: true })} className="flex h-10 items-center gap-1.5 rounded-full border-0 bg-paper px-3.5 text-[0.875rem] font-bold"><SpeakerHigh weight="duotone" />{L({ en: 'Hear again', hi: 'फिर सुनाओ', hinglish: 'Phir sunao' })}</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ done
function Done({ app, saved, onClose }) {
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
  const metaLine = [x?.bill_no != null && `${t('bill')} ${billNo(x.bill_no)}`, (k === 'udhaar' || k === 'got') && last.afterBalance != null ? `${L({ en: 'Owes', hi: 'बाकी', hinglish: 'Baaki' })} ${inr(last.afterBalance)}` : stockLeft, queuedOnly && t('queuedNote')].filter(Boolean).join(' · ');
  const glow = meta.tint || (reversal ? 'var(--color-well)' : 'var(--color-cash-tint)');
  const amount = reversal ? last.p.target?.amount_paise || 0 : saved.length > 1 ? total : x?.amount_paise ?? Math.round((last.p.amount || 0) * 100);
  const canUndo = saved.length === 1 && x && !x.reversed;
  return (
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-40 mx-auto flex max-w-[480px] animate-fade flex-col items-center"
      style={{ background: `radial-gradient(80% 50% at 50% 30%, ${glow}, rgba(243,244,240,0) 70%), var(--color-paper)` }}>
      <div className="mt-[max(120px,18dvh)]"><CheckBurst bg={meta.bg || (reversal ? 'var(--color-ink)' : 'var(--color-cash)')} /></div>
      <span className="mt-7 animate-in text-[1.0625rem] font-semibold text-sub-2 [animation-delay:.3s]" aria-live="polite">{label}</span>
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
          <button type="button" onClick={() => { onClose(); app.openSheet('entry', editPayload(x)); }} className="flex h-11 items-center gap-1.5 rounded-full border-0 bg-white px-4 text-[0.9375rem] font-bold shadow-card"><PencilSimple weight="bold" />{t('edit')}</button>
        </div>
      )}
      <div className="absolute inset-x-4 bottom-[max(24px,env(safe-area-inset-bottom))] grid animate-in grid-cols-[1fr_1.4fr] gap-2.5 [animation-delay:.6s]">
        <PrimaryButton tone="white" className="h-[60px]" onClick={() => { onClose(); app.go('home'); }}>{L({ en: 'Home', hi: 'होम', hinglish: 'Home' })}</PrimaryButton>
        <PrimaryButton className="h-[60px]" onClick={() => { app.beginTurn(); app.onMic(); }}><Microphone weight="fill" />{L({ en: 'Next sale', hi: 'अगली बिक्री', hinglish: 'Agli sale' })}</PrimaryButton>
      </div>
    </div>
  );
}
