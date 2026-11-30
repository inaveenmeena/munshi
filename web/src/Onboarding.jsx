import { useState } from 'react';
import { Munshi, Wordmark } from './Munshi.jsx';
import { Icon } from './icons.jsx';
import { LANGS, tr } from './i18n.js';
import { istToday } from './lib.js';

// Welcome + four skippable steps: language → shop name → how a पर्ची works →
// microphone (explained before the browser asks). Every step has Back and Skip.
const S = (hi, hinglish, en, ta) => ({ hi, hinglish, en, ta: ta || en });
const T = {
  hello: S('नमस्ते, मैं मुंशी हूँ।', 'Namaste, main Munshi hoon.', "Namaste, I'm Munshi.", 'வணக்கம், நான் முன்ஷி.'),
  lead: S('आप बोलिए, मैं आपकी बही लिखूँगा — उधार, वसूली, बिक्री, खर्चा और माल।', 'Aap boliye, main aapki bahi likhunga — udhaar, vasooli, bikri, kharcha aur maal.', 'You speak, I write your shop book — credit, collections, sales, expenses and stock.', 'நீங்கள் பேசுங்கள், நான் உங்கள் கணக்கை எழுதுகிறேன்.'),
  start: S('शुरू करें', 'Shuru karein', 'Get started', 'தொடங்கு'),
  skipAll: S('सीधे दुकान खोलें', 'Seedhe dukaan kholein', 'Skip to the shop', 'நேராக கடைக்கு'),
  noData: S('कोई खाता नहीं, कोई पासवर्ड नहीं। सब इसी फ़ोन पर।', 'Koi account nahi, koi password nahi. Sab isi phone par.', 'No account, no password. Everything stays on this phone.', 'கணக்கு இல்லை, கடவுச்சொல் இல்லை.'),
  step: S('चरण', 'Step', 'Step', 'படி'),
  of: S('में से', 'of', 'of', '/'),
  back: S('पीछे', 'Peeche', 'Back', 'பின்'),
  skip: S('छोड़ें', 'Chhodein', 'Skip', 'தவிர்'),
  next: S('आगे', 'Aage', 'Next', 'அடுத்து'),
  langQ: S('किस भाषा में बात करें?', 'Kis bhasha mein baat karein?', 'Which language should we speak?', 'எந்த மொழியில் பேசலாம்?'),
  langNote: S('बाद में सेटिंग में बदल सकते हैं।', 'Baad mein settings mein badal sakte hain.', 'You can change this later in settings.', 'பின்னர் மாற்றலாம்.'),
  shopQ: S('आपकी दुकान का नाम?', 'Aapki dukaan ka naam?', "What's your shop called?", 'உங்கள் கடையின் பெயர்?'),
  shopNote: S('बही के ऊपर यही छपेगा।', 'Bahi ke upar yahi chhapega.', 'It goes at the top of your book.', 'கணக்கின் மேல் அச்சிடப்படும்.'),
  shopPh: S('जैसे: शर्मा किराना स्टोर', 'Jaise: Sharma Kirana Store', 'e.g. Sharma Kirana Store', 'எ.கா. சர்மா கிரானா'),
  howQ: S('हर बात एक पर्ची बनती है', 'Har baat ek parchi banti hai', 'Everything you say becomes a slip', 'நீங்கள் சொல்வது ஒரு சீட்டாகும்'),
  h1: S('बोलिए', 'Boliye', 'Speak', 'பேசுங்கள்'),
  h1s: S('जैसे ग्राहक से बात करते हैं, वैसे ही।', 'Jaise grahak se baat karte hain, waise hi.', 'The way you talk to a customer.', 'வாடிக்கையாளரிடம் பேசுவது போல.'),
  h2: S('पर्ची देखिए', 'Parchi dekhiye', 'Check the slip', 'சீட்டைப் பாருங்கள்'),
  h2s: S('मुंशी नाम, रकम और किस्म लिखकर दिखाता है। शक हो तो पूछता है।', 'Munshi naam, rakam aur kism likh kar dikhata hai. Shak ho to poochhta hai.', 'Munshi writes the name, amount and kind. When unsure, he asks.', 'பெயர், தொகை எழுதிக் காட்டும்.'),
  h3: S('दर्ज कीजिए', 'Darj kijiye', 'Confirm it', 'பதிவு செய்யுங்கள்'),
  h3s: S('आपके हाँ कहने पर ही बही में जाती है। गलती? वापस ले लीजिए — कुछ मिटता नहीं।', 'Aapke haan kehne par hi bahi mein jaati hai. Galti? Wapas le lijiye — kuch mitta nahi.', 'Nothing is saved until you say yes. Mistake? Reverse it — nothing is erased.', 'நீங்கள் சரி சொன்னால் மட்டுமே பதிவு.'),
  micQ: S('माइक की इजाज़त', 'Mic ki ijaazat', 'Microphone access', 'மைக் அனுமதி'),
  micLead: S('मुंशी तभी सुनता है जब आप बटन दबाते हैं। अगले कदम पर ब्राउज़र पूछेगा — “Allow” दबाइए।', 'Munshi tabhi sunta hai jab aap button dabate hain. Agle kadam par browser poochhega — “Allow” dabaiye.', 'Munshi only listens while you hold the button. Your browser will ask next — tap “Allow”.', 'பொத்தானை அழுத்தும்போது மட்டுமே கேட்கும்.'),
  micBtn: S('माइक चालू करें', 'Mic chalu karein', 'Turn on the mic', 'மைக்கை இயக்கு'),
  micLater: S('अभी नहीं, लिखकर चलाऊँगा', 'Abhi nahi, likh kar chalaunga', "Not now, I'll type", 'இப்போது வேண்டாம்'),
  micOk: S('माइक तैयार है।', 'Mic taiyaar hai.', 'Mic is ready.', 'மைக் தயார்.'),
  micNo: S('इजाज़त नहीं मिली। आप लिखकर भी चला सकते हैं।', 'Ijaazat nahi mili. Aap likh kar bhi chala sakte hain.', 'No permission. You can type instead.', 'அனுமதி இல்லை. தட்டச்சு செய்யலாம்.'),
  open: S('बही खोलें', 'Bahi kholein', 'Open my book', 'கணக்கைத் திற'),
};

export function Onboarding({ lang, setLang, shop, setShop, onDone }) {
  const [step, setStep] = useState(0); // 0 = welcome, 1..4 = steps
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
      <div className="onb">
        <div className="onb-top"><span className="mono">No. 0001</span>
          <div className="seg" style={{ width: 168 }}>
            {['hi', 'en'].map((id) => <button key={id} aria-pressed={lang === id} onClick={() => setLang(id)}>{id === 'hi' ? 'हिंदी' : 'English'}</button>)}
          </div>
        </div>
        <div className="onb-body">
          <div className="onb-hero">
            <span className="frame"><Munshi expression="happy" size={112} framed title="Munshi" /></span>
            <Wordmark size={56} />
            <h1>{L(T.hello)}</h1>
            <p className="lead">{L(T.lead)}</p>
          </div>
          <div className="pad" aria-hidden="true">
            <div className="sheet-paper">
              <div className="pad-head"><h2>{L({ hi: 'आज का हिसाब', hinglish: 'Aaj ka hisaab', en: "Today's account", ta: 'இன்றைய கணக்கு' })}</h2><span className="mono">No. 0042</span></div>
              <div className="line"><span className="lab hand" style={{ color: 'var(--carbon)' }}>“Ramesh ne 500 udhaar liya”</span><span className="v num">₹500</span></div>
              <div className="line"><span className="lab hand" style={{ color: 'var(--carbon)' }}>“Mohan ne 300 diye”</span><span className="v num">₹300</span></div>
            </div>
          </div>
        </div>
        <div className="onb-foot">
          <button className="btn primary block" onClick={() => setStep(1)}>{L(T.start)}<Icon name="chev" size={20} /></button>
          <button className="btn block" onClick={onDone}>{L(T.skipAll)}</button>
          <p className="small muted" style={{ margin: '4px 0 0', textAlign: 'center' }}>{L(T.noData)}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="onb">
      <div className="onb-top">
        <button className="linkbtn" onClick={() => setStep(step - 1)}><Icon name="back" size={18} />{L(T.back)}</button>
        <span className="mono">{L(T.step)} {step}/4</span>
        {step < 4 ? <button className="linkbtn" onClick={next}>{L(T.skip)}</button> : <span style={{ width: 48 }} />}
      </div>

      <div className="onb-body" style={{ justifyContent: 'flex-start' }}>
        {step === 1 && (
          <>
            <h1>{L(T.langQ)}</h1>
            <div className="lang-grid" role="group" aria-label={L(T.langQ)}>
              {LANGS.map((x) => (
                <button key={x.id} lang={x.id === 'hinglish' ? 'en' : x.id} aria-pressed={lang === x.id} onClick={() => setLang(x.id)}>
                  {x.label}{lang === x.id && <Icon name="check" size={20} />}
                </button>
              ))}
            </div>
            <p className="small muted" style={{ marginTop: 16 }}>{L(T.langNote)}</p>
          </>
        )}

        {step === 2 && (
          <>
            <h1>{L(T.shopQ)}</h1>
            <p className="lead" style={{ margin: '8px 0 24px' }}>{L(T.shopNote)}</p>
            <input className="hand" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={L(T.shopPh)} aria-label={L(T.shopQ)} autoFocus enterKeyHint="next" onKeyDown={(e) => e.key === 'Enter' && next()} maxLength={40} />
            <div className="top" style={{ position: 'static', marginTop: 24, border: 'var(--frame)', borderBottom: '3px double var(--ink)', background: 'var(--sheet)' }} aria-hidden="true">
              <Munshi framed size={40} title="" />
              <div className="title"><b>{name.trim() || L(T.shopPh).replace(/^[^:]*:\s*|^e\.g\.\s*/, '')}</b><span className="date">{istToday().split('-').reverse().join('·')}</span></div>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h1>{L(T.howQ)}</h1>
            <div className="onb-steps">
              <div className="onb-step"><span className="n">01</span><span><b>{L(T.h1)}</b>{L(T.h1s)}<span className="eg">“Ramesh ne 500 ka samaan udhaar liya”</span></span></div>
              <div className="onb-step"><span className="n">02</span><span><b>{L(T.h2)}</b>{L(T.h2s)}</span></div>
              <div className="onb-step"><span className="n">03</span><span><b>{L(T.h3)}</b>{L(T.h3s)}</span></div>
            </div>
            <div className="slip" style={{ marginTop: 24 }} aria-hidden="true">
              <div className="stamp">{L({ hi: 'दर्ज', hinglish: 'Darj', en: 'Saved', ta: 'பதிவு' })}</div>
              <div className="slip-kind"><span className="tag earth">{L({ hi: 'उधार', hinglish: 'Udhaar', en: 'Credit', ta: 'கடன்' })}</span><span className="slip-no">0043</span></div>
              <div className="slip-amt num">₹500</div>
              <dl><dt>{L({ hi: 'ग्राहक', hinglish: 'Grahak', en: 'Customer', ta: 'வாடிக்கையாளர்' })}</dt><dd>Ramesh</dd></dl>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <span className="frame" style={{ marginBottom: 24 }}><Munshi expression={mic === 'ok' ? 'happy' : mic === 'denied' ? 'concerned' : 'listening'} size={96} framed title="" /></span>
            <h1>{L(T.micQ)}</h1>
            <p className="lead" style={{ marginTop: 8 }}>{mic === 'ok' ? L(T.micOk) : mic === 'denied' ? L(T.micNo) : L(T.micLead)}</p>
          </>
        )}
      </div>

      <div className="onb-foot">
        <div className="dots" aria-hidden="true">{[1, 2, 3, 4].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
        {step === 4 && mic === 'ask' && typeof navigator !== 'undefined' && navigator.mediaDevices ? (
          <>
            <button className="btn primary block" onClick={askMic}><Icon name="mic" size={22} />{L(T.micBtn)}</button>
            <button className="btn block" onClick={finish}>{L(T.micLater)}</button>
          </>
        ) : (
          <button className="btn primary block" onClick={next}>{step === 4 ? L(T.open) : L(T.next)}<Icon name="chev" size={20} /></button>
        )}
      </div>
    </div>
  );
}
