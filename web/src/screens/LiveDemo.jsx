import { useEffect, useState } from 'react';
import { api } from '../lib.js';
import { TopBar, Logo, PrimaryButton } from '../ui.jsx';
import { BillDraft } from '../talk/BillDraft.jsx';
import { Answer } from '../talk/Answer.jsx';
import { Home } from './Home.jsx';
import { Khata } from './Khata.jsx';
import { Stock } from './Stock.jsx';
import { Stats } from './Stats.jsx';
import { demoSteps, demoResult } from './demoSteps.js';

const views = { collection: Khata, stock_add: Stock, expense: Stats, sales: Home };

function Preview({ app, step, result }) {
  const [bill] = useState(() => {
    if (!['cash_sale', 'credit_sale'].includes(step.type)) return null;
    const p = result.proposals[0];
    return { lines: app.linesOf(p), mode: p.type === 'credit_sale' ? 'udhaar' : 'cash', modeSaid: true, customer: p.customer };
  });
  if (bill) return <div className="px-3"><BillDraft app={app} bill={bill} reviewing /></div>;
  if (step.intent === 'top_debtor') return <Answer app={app} item={result} />;
  const View = views[step.type || step.intent] || Khata;
  return <View app={app} />;
}

export function LiveDemo({ app }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [loaded, setLoaded] = useState(null);
  const step = demoSteps[index];
  const last = index === demoSteps.length - 1;
  const current = loaded?.step === step ? loaded : null;
  useEffect(() => {
    let active = true;
    api('/api/understand/preview', { method: 'POST', body: { text: step.phrase } })
      .then(result => { if (active) setLoaded({ step, result, text: demoResult(step, result) }); })
      .catch(() => { if (active) setLoaded({ step, error: true }); });
    return () => { active = false; };
  }, [step]);
  useEffect(() => {
    if (!playing || !current || last) return;
    const timer = setTimeout(() => setIndex(i => i + 1), 6000);
    return () => clearTimeout(timer);
  }, [playing, current, last]);
  useEffect(() => {
    const pause = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, []);
  let caption = 'Samajh raha hoon…';
  if (current?.error) caption = 'Connection check karein.';
  else if (current) caption = current.text || 'Is dukaan mein sample match nahi hua.';
  return (
    <section className="flex h-[calc(100dvh-max(12px,env(safe-area-inset-top)))] flex-col gap-3 pb-[max(12px,env(safe-area-inset-bottom))]">
      <TopBar title="Live demo" back={app.t('close')} close onBack={() => app.go('settings')} right={<Logo className="h-5" />} />
      <div className="mx-4 flex gap-1" aria-hidden="true">
        {demoSteps.map((s, i) => <span key={s.title} className={`h-1 flex-1 rounded-full ${i <= index ? 'bg-forest' : 'bg-line-2'}`} />)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto" key={index}>
        <div className="mx-3 mb-3 rounded-[24px] bg-forest p-5 text-white" aria-live="polite">
          <div className="text-sm font-semibold text-lime">Sample {index + 1} / {demoSteps.length} · {step.title}</div>
          <h2 className="my-3 text-[1.4rem] leading-tight font-bold">“{step.phrase}”</h2>
          {(!current?.text || step.intent !== 'top_debtor') && <div className="text-base leading-snug">{caption}</div>}
        </div>
        {current?.text && <div inert className="pointer-events-none relative isolate overflow-hidden [contain:paint]"><Preview app={app} step={step} result={current.result} /></div>}
      </div>
      <div className="text-center text-sm font-semibold text-sub">Mic band hai · Koi entry save nahi hogi</div>
      <div className="flex items-center gap-2 px-4">
        <button type="button" disabled={!index} className="min-h-12 flex-1 rounded-full border-0 bg-white font-semibold disabled:opacity-40" onClick={() => setIndex(index - 1)}>Peeche</button>
        <PrimaryButton className="flex-1" onClick={() => { if (last) setIndex(0); setPlaying(last || !playing); }}>{last ? 'Replay' : playing ? 'Pause' : 'Play'}</PrimaryButton>
        <button type="button" className="min-h-12 flex-1 rounded-full border-0 bg-white font-semibold" onClick={() => last ? app.go('settings') : setIndex(index + 1)}>{last ? 'Ho gaya' : 'Aage'}</button>
      </div>
    </section>
  );
}
