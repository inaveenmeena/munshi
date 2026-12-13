// First run: the promise, language, shop name, how it works, and the mic.
import { useState } from 'react';
import { ArrowRight, Microphone, Check, Handshake, Calculator, Package, CaretLeft } from '@phosphor-icons/react';
import { LANGS, tr } from './i18n.js';
import { Logo, Orb, Bars, PrimaryButton, cx } from './ui.jsx';

export function Onboarding({ lang, setLang, shop, setShop, onDone }) {
  const [step, setStep] = useState(0); // 0 welcome, 1 language, 2 shop, 3 how, 4 mic
  const [name, setName] = useState(shop || '');
  const [mic, setMic] = useState('ask'); // ask | ok | denied
  const L = (o) => tr(o, lang);
  const finish = () => { if (name.trim()) setShop(name.trim()); onDone(); };
  const next = () => (step >= 4 ? finish() : setStep(step + 1));

  async function askMic() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((tk) => tk.stop());
      setMic('ok');
    } catch { setMic('denied'); }
  }

  if (step === 0) {
    return (
      <div className="night mx-auto flex min-h-dvh max-w-[480px] flex-col px-6 pt-[max(24px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]">
        <Logo white className="h-[clamp(42px,13vw,58px)] max-w-full self-center object-contain animate-in" alt="Munshi" />
        <div className="flex flex-1 flex-col items-center justify-center gap-6 py-6">
          <Orb on><Bars live color="var(--color-lime)" /></Orb>
          <h1 className="m-0 animate-in text-center text-[2.5rem] leading-[1.04] font-extrabold tracking-[-.035em] text-balance [animation-delay:.15s]">
            {L({ en: 'Say the sale.', hi: 'बिक्री बोलिए।', hinglish: 'Sale boliye.' })}<br /><span className="text-lime">{L({ en: 'Munshi keeps the books.', hi: 'हिसाब मुंशी रखेगा।', hinglish: 'Hisaab Munshi rakhega.' })}</span>
          </h1>
          <p className="m-0 max-w-[320px] animate-in text-center text-[1.0625rem] leading-normal text-white/75 [animation-delay:.25s]">{L({ en: 'Cash, UPI and udhaar written down as you speak. Count the drawer at night. Know what to order.', hi: 'नकद, UPI और उधार, बोलते ही लिखा जाए। रात को गल्ला मिलाइए। पता रहे क्या मँगाना है।', hinglish: 'Cash, UPI aur udhaar, bolte hi likha jaaye. Raat ko galla milaiye. Pata rahe kya mangana hai.' })}</p>
        </div>
        <PrimaryButton tone="lime" className="h-[60px] w-full" onClick={next}>{L({ en: 'Get started', hi: 'शुरू करें', hinglish: 'Shuru karein' })}<ArrowRight weight="bold" /></PrimaryButton>
      </div>
    );
  }

  const steps = {
    1: {
      title: L({ en: 'Which language?', hi: 'कौन सी भाषा?', hinglish: 'Kaun si bhasha?' }),
      sub: L({ en: 'You can speak in any of them. Change it any time in Settings.', hi: 'किसी में भी बोलिए। सेटिंग में कभी भी बदलिए।', hinglish: 'Kisi mein bhi boliye. Settings mein kabhi bhi badaliye.' }),
      body: (
        <div role="radiogroup" aria-label="Language" className="flex flex-col gap-2.5">
          {LANGS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={lang === l.id} onClick={() => setLang(l.id)}
              className={cx('flex min-h-[72px] items-center justify-between gap-3 rounded-[22px] border-0 px-5 py-3 text-left', lang === l.id ? 'bg-forest text-lime' : 'bg-white text-ink shadow-card')}>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[1.25rem] font-bold">{l.label}</span>
                <span lang={l.id === 'hinglish' ? 'hi-Latn' : l.id} className={cx('text-[0.875rem] font-medium', lang === l.id ? 'text-white/80' : 'text-sub')}>{l.sample}</span>
              </span>
              {lang === l.id && <Check weight="bold" className="shrink-0" />}
            </button>
          ))}
        </div>
      ),
    },
    2: {
      title: L({ en: 'What is your shop called?', hi: 'दुकान का नाम क्या है?', hinglish: 'Dukaan ka naam kya hai?' }),
      sub: L({ en: 'It goes on bills and WhatsApp reminders.', hi: 'यह बिल और WhatsApp याद-दिहानी पर जाता है।', hinglish: 'Yeh bill aur WhatsApp reminder par jaata hai.' }),
      body: (
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && next()} aria-label={L({ en: 'Shop name', hi: 'दुकान का नाम', hinglish: 'Dukaan ka naam' })} placeholder="Ramesh Kirana Store"
          className="h-16 w-full rounded-[22px] border-0 bg-white px-5 text-[1.25rem] font-bold shadow-card outline-none focus-visible:outline-3 focus-visible:outline-cash" />
      ),
    },
    3: {
      title: L({ en: 'How Munshi works', hi: 'मुंशी कैसे काम करता है', hinglish: 'Munshi kaise kaam karta hai' }),
      sub: L({ en: 'Saved at once. Undo is one tap. Munshi asks only when unsure.', hi: 'तुरंत लिखा जाता है। Undo एक टैप। शक हो तभी पूछता है।', hinglish: 'Turant likha jaata hai. Undo ek tap. Shak ho tabhi poochta hai.' }),
      body: (
        <div className="flex flex-col gap-2.5">
          {[[Microphone, 'var(--color-lime-soft)', 'var(--color-forest)', L({ en: '“2 kilo cheeni, 1 Maggi, 110 rupaye, UPI”', hi: '“2 किलो चीनी, 1 मैगी, 110 रुपये, UPI”', hinglish: '“2 kilo cheeni, 1 Maggi, 110 rupaye, UPI”' }), L({ en: 'Say the items, the total and how they paid.', hi: 'सामान, कुल रकम और भुगतान बोलिए।', hinglish: 'Samaan, total aur payment boliye.' })],
            [Handshake, 'var(--color-udh-tint)', 'var(--color-udh-ink)', L({ en: 'Udhaar on the khata', hi: 'उधार खाते में', hinglish: 'Udhaar khate mein' }), L({ en: 'Who owes what, and a WhatsApp reminder.', hi: 'किसका कितना बाकी, और WhatsApp याद-दिहानी।', hinglish: 'Kiska kitna baaki, aur WhatsApp reminder.' })],
            [Calculator, 'var(--color-cash-tint)', 'var(--color-cash-ink)', L({ en: 'Close the day', hi: 'दिन बंद करें', hinglish: 'Din band karein' }), L({ en: 'Count the drawer, Munshi finds the gap.', hi: 'गल्ला गिनिए, अंतर मुंशी ढूँढेगा।', hinglish: 'Galla giniye, antar Munshi dhoondhega.' })],
            [Package, 'var(--color-paper)', 'var(--color-ink)', L({ en: 'Stock and order list', hi: 'माल और ऑर्डर सूची', hinglish: 'Stock aur order list' }), L({ en: 'What runs out soon, and what to buy.', hi: 'क्या ख़त्म होगा, क्या मँगाना है।', hinglish: 'Kya khatam hoga, kya mangana hai.' })]].map(([I, bg, fg, a, b]) => (
            <div key={a} className="flex items-center gap-3.5 rounded-[22px] bg-white p-4 shadow-card">
              <span className="grid size-11 shrink-0 place-items-center rounded-[15px] text-[1.25rem]" style={{ background: bg, color: fg }}><I weight="duotone" /></span>
              <span className="flex flex-col leading-tight"><span className="text-[1rem] font-bold">{a}</span><span className="text-[0.875rem] text-sub">{b}</span></span>
            </div>
          ))}
        </div>
      ),
    },
    4: {
      title: L({ en: 'Let Munshi hear you', hi: 'मुंशी को सुनने दीजिए', hinglish: 'Munshi ko sunne dijiye' }),
      sub: mic === 'denied' ? L({ en: 'The mic is blocked. You can still use Touch mode or type.', hi: 'माइक बंद है। टच या लिखकर भी चलेगा।', hinglish: 'Mic band hai. Touch ya likhkar bhi chalega.' }) : L({ en: 'Your phone will ask once. Munshi listens only when you tap the mic.', hi: 'फ़ोन एक बार पूछेगा। मुंशी तभी सुनता है जब आप माइक दबाएँ।', hinglish: 'Phone ek baar poochega. Munshi tabhi sunta hai jab aap mic dabayein.' }),
      body: (
        <div className="flex justify-center py-6">
          <button type="button" onClick={askMic} aria-label={L({ en: 'Allow microphone', hi: 'माइक की अनुमति दें', hinglish: 'Mic ki permission dein' })} className="rounded-full border-0 bg-transparent p-0">
            <span className="mic-ball grid size-[120px] place-items-center rounded-full text-[2.75rem] text-forest">{mic === 'ok' ? <Check weight="bold" /> : <Microphone weight="fill" />}</span>
          </button>
        </div>
      ),
    },
  }[step];

  return (
    <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col bg-paper px-5 pt-[max(16px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]">
      <div className="flex items-center gap-3">
        <button type="button" aria-label={L({ en: 'Back', hi: 'पीछे', hinglish: 'Peeche' })} onClick={() => setStep(step - 1)} className="grid size-11 place-items-center rounded-full border-0 bg-white text-[1.25rem] shadow-card"><CaretLeft weight="bold" /></button>
        <div className="flex flex-1 gap-1.5" aria-label={`${step} / 4`}>{[1, 2, 3, 4].map((i) => <span key={i} className={cx('h-1.5 flex-1 rounded-full transition-colors', i <= step ? 'bg-forest' : 'bg-line-2')} />)}</div>
        <button type="button" onClick={finish} className="h-11 rounded-full border-0 bg-transparent px-2 text-[0.9375rem] font-semibold text-sub">{L({ en: 'Skip', hi: 'छोड़ें', hinglish: 'Skip' })}</button>
      </div>
      <Logo className="mt-4 h-[clamp(32px,10vw,44px)] max-w-full self-center object-contain" />
      <div key={step} className="flex flex-1 animate-in flex-col gap-2 pt-5">
        <h1 className="m-0 text-[1.875rem] leading-[1.08] font-extrabold tracking-[-.035em]">{steps.title}</h1>
        <p className="m-0 pb-5 text-[1rem] text-sub">{steps.sub}</p>
        {steps.body}
      </div>
      <PrimaryButton className="h-[60px] w-full" onClick={step === 4 && mic === 'ask' ? askMic : next}>
        {step === 4 ? (mic === 'ask' ? <><Microphone weight="fill" />{L({ en: 'Allow the mic', hi: 'माइक चालू करें', hinglish: 'Mic chalu karein' })}</> : <>{L({ en: 'Open Munshi', hi: 'मुंशी खोलें', hinglish: 'Munshi kholein' })}<ArrowRight weight="bold" /></>) : <>{L({ en: 'Next', hi: 'आगे', hinglish: 'Aage' })}<ArrowRight weight="bold" /></>}
      </PrimaryButton>
    </div>
  );
}
