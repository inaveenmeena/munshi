import { Microphone, CaretRight } from '@phosphor-icons/react';
import { Sheet } from '../ui.jsx';
import { Title } from './controls.jsx';

export function DemoSheet({ app, close }) {
  const { t } = app;
  const phrases = ['2 kilo cheeni, 5 kilo aata aur 2 Parle-G, UPI se', 'Ramesh ne ₹500 ka samaan udhaar liya.', 'Mohan ne ₹300 purana udhaar wapas kar diya.', 'Aaj saade chaar hazaar ki sale hui aur ₹800 ka stock kharida.', 'Aaj meri total sale kitni hui?', 'Sabse zyada udhaar kis customer ka hai?', 'Suresh ne udhaar liya', 'Imran ne 150 ka saman liya', 'रमेश ने दो सौ रुपये वापस दिए', 'Ramesh ne 500 ka samaan liya, 200 diye baaki udhaar', 'Cheeni ke 5 packet bache hain', 'Kaun sa samaan khatam hone wala hai?', 'Aaj ka hisaab batao'];
  return (
    <Sheet onClose={close} label={t('demo')}>
      <Title sub={t('demoNote')}>{t('demo')}</Title>
      <div className="[&>*:not(:last-child)]:border-b [&>*:not(:last-child)]:border-line">
        {phrases.map((q) => (
          <button key={q} type="button" onClick={() => { close(); app.handleUtterance(q, 'demo'); }} className="flex w-full items-center gap-3 border-0 bg-transparent py-3 text-left">
            <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-lime-soft text-amount text-forest"><Microphone weight="fill" /></span>
            <span className="flex-1 text-body font-semibold">“{q}”</span><CaretRight weight="bold" className="text-faint" />
          </button>
        ))}
      </div>
    </Sheet>
  );
}
