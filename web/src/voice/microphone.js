import { STR } from '../i18n.js';
import { buzz, tour } from '../lib.js';
import { listen, stopSpeaking } from '../voice.js';
import { loadRnnoise } from './filters.js';

export function createMicrophone({ engine, bump, talk, speechLang, session, livePreview, turns }) {
  const { mic, setMic, setLive, listener, turnGen, tapStop, counter, speak, openTalk, beginTurn, addBot } = session;
  const { preview, clearPreview, holdPreview, hearLive } = livePreview;
  const { handleUtterance } = turns;
  // Fetch the noise model before the first tap, so no opening words are lost while it loads.
  if (engine === 'sarvam') loadRnnoise().catch(() => {});

  function finishListening() {
    if (!listener.current) return;
    setMic('processing');
    listener.current.stop();
  }

  function onMic() {
    if (mic === 'listening') return finishListening();
    if (mic === 'processing') return;
    counter.current.hold = false;
    counter.current.misses = 0;
    startListening();
  }
  /** The Maal page's mics: 'add' ("20 kilo cheeni aaya") or 'count' ("Maggi 20", "cheeni khatam"). */
  function onStockMic(kind = 'count') {
    if (!talk.current.open) { talk.current.feed = []; openTalk(); }
    talk.current.stockMode = kind === 'add' ? 'add' : 'count';
    onMic();
  }
  /** Orb tap in counter mode: pause listening without closing; tap again to go on.
   *  With tap-to-stop, the tap while listening means "done": write it, then listen for the next. */
  function pauseCounter() {
    if (mic === 'listening' && tapStop) return finishListening();
    if (mic === 'listening') { counter.current.hold = true; listener.current?.abort(); listener.current = null; setMic('idle'); bump(); return; }
    onMic();
  }
  function startListening() {
    stopSpeaking();
    if (engine === 'none' && !tour.say) { beginTurn(); addBot(STR.noSpeech, { error: true }); speak(STR.noSpeech); return; }
    beginTurn();
    setMic('listening');
    buzz(30);
    setLive('');
    const gen = turnGen.current;
    let ctl, submitted = false, ended = false;
    ctl = listen(engine, speechLang, {
      onInterim: (txt) => {
        if (gen !== turnGen.current || ended || submitted || !txt?.replace(/…/g, '').trim()) return;
        setLive(txt);
        hearLive(txt, gen);
      },
      onFinal: (r) => {
        if (gen !== turnGen.current || submitted) return;
        submitted = true;
        counter.current.misses = 0;
        holdPreview();
        handleUtterance(r.text, 'voice', r.engine === 'sarvam' ? `Sarvam · ${r.language || ''}` : r.language, r.english, r.alternatives);
      },
      onError: (msg) => {
        if (gen !== turnGen.current) return;
        const denied = /permission|ijaazat|allow/i.test(msg);
        addBot(denied ? STR.micBlocked : { hi: msg, hinglish: msg, en: msg }, { error: true });
        speak(denied ? STR.micBlocked : { hi: msg, hinglish: msg, en: msg });
      },
      onEnd: () => {
        ended = true;
        if (gen !== turnGen.current || (ctl && listener.current !== ctl)) return;
        listener.current = null;
        if (!preview.current.held) clearPreview();
        if (!submitted) setMic('idle');
      },
    }, { manual: tapStop });
    if (!ended) listener.current = ctl;
  }

  return { onMic, onStockMic, pauseCounter };
}
