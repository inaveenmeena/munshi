// Speech in and out.
//  Input engines (picked automatically, always labelled honestly in the UI):
//   1. 'sarvam'  — record audio, send to our server, which calls Sarvam STT.
//   2. 'browser' — the browser's built-in SpeechRecognition (Chrome/Edge/Android).
//   3. 'none'    — no live speech; the user types or taps demo phrases.
//  Output: Sarvam TTS via server when configured, else browser speechSynthesis.

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

export function pickEngine(config) {
  const canRecord = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  if (config?.speech?.sarvam && canRecord) return 'sarvam';
  if (SR) return 'browser';
  return 'none';
}

export const ENGINE_LABEL = {
  sarvam: 'Live speech · Sarvam AI',
  browser: 'Live speech · browser engine',
  none: 'No live speech in this browser — type or use Demo',
};

/**
 * Start listening. Returns a controller with stop()/abort().
 * cb: { onInterim(text), onFinal({text, language, english, engine}), onError(msg), onEnd() }
 * opts.manual: the shopkeeper taps again when done, so pauses never end the turn (a long bill
 * read off a list, a customer interrupting). Only the safety cap (MANUAL_MAX_MS) ends it.
 */
export function listen(engine, lang, cb, opts = {}) {
  const manual = !!opts.manual;
  if (engine === 'browser') return listenBrowser(lang, cb, manual);
  // Tamil still goes through the upload path: it also needs an English rendering for the parser
  if (engine === 'sarvam') return lang === 'ta-IN' ? listenSarvam(lang, cb, manual) : listenStream(lang, cb, manual);
  cb.onError('Live speech not available here. Please type, or use a Demo phrase.');
  cb.onEnd();
  return { stop() {}, abort() {} };
}

// How long a pause ends the turn. People pause mid-bill to look at the shelf or count, and a
// sentence that ends on a joining word or a bare number is clearly not finished.
const PAUSE_DONE_MS = 1500;
const PAUSE_MORE_MS = 3000;
const PAUSE_FAST_MS = 700; // the sentence ended on how they paid or on "rupaye": nothing more is coming
const WAIT_FOR_SPEECH_MS = 8000;
const MAX_TURN_MS = 30000;
const MANUAL_MAX_MS = 90000; // tap-to-stop: a forgotten mic still closes
// A bare number at the end is usually the amount, i.e. the end of a sale ("doodh 30"), so it
// gets the normal pause, not the long one.
const UNFINISHED = /(\b(aur|and|phir|fir|ka|ki|ke|ko|se|mein|me|wala|wali|matlab|yaani|um+|uh+|hmm+)|और|का|की|के|को|से|में)[\s.,।]*$/i;
const FINISHED = /(\b(cash|nakad|upi|paytm|phone ?pe|gpay|online|udhaar|udhar|khate mein|rupaye|rupees|rupay)|कैश|नकद|यूपीआई|उधार|रुपये|₹\s?\d+)[\s.,।!]*$/i;
export const pauseFor = (text) => {
  const t = String(text || '').trim();
  if (UNFINISHED.test(t)) return PAUSE_MORE_MS;
  if (FINISHED.test(t)) return PAUSE_FAST_MS;
  return PAUSE_DONE_MS;
};

function listenBrowser(lang, cb, manual = false) {
  const rec = new SR();
  rec.lang = lang || 'hi-IN';
  rec.interimResults = true;
  // continuous: Chrome would otherwise end the turn at the first short pause.
  // We decide when the turn is over (pauseFor), not the browser.
  rec.continuous = true;
  rec.maxAlternatives = 1;
  let finalText = '';
  let heard = '';
  let carried = ''; // words from before a browser restart
  let ended = false;
  let errored = false;
  let stopping = false;
  let restarts = 0;
  let endTimer;
  const t0 = performance.now();
  const stop = () => { stopping = true; clearTimeout(endTimer); clearTimeout(maxTimer); try { rec.stop(); } catch {} };
  const turnMs = manual ? MANUAL_MAX_MS : MAX_TURN_MS;
  const arm = (ms) => { if (manual) return; clearTimeout(endTimer); endTimer = setTimeout(stop, ms); };
  arm(WAIT_FOR_SPEECH_MS); // nothing said at all
  const maxTimer = setTimeout(stop, turnMs);
  rec.onresult = (e) => {
    let interim = '';
    finalText = '';
    for (let i = 0; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript + ' ';
      else interim += r[0].transcript;
    }
    heard = (carried + finalText + interim).replace(/\s+/g, ' ').trim();
    cb.onInterim(heard);
    arm(pauseFor(heard));
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech' && !stopping && (manual || restarts < 2)) return; // onend restarts it
    errored = true;
    const map = {
      'no-speech': 'Kuch sunai nahi diya — dobara boliye.',
      'audio-capture': 'Microphone nahi mila.',
      'not-allowed': 'Microphone ki permission nahi mili. Browser settings mein allow karein, ya type karein.',
      network: 'Browser speech service tak network nahi pahunch raha — type karke try karein.',
      aborted: '',
    };
    const msg = map[e.error] ?? `Speech error: ${e.error}`;
    if (msg) cb.onError(msg);
  };
  rec.onend = () => {
    if (ended) return;
    // The browser sometimes ends on its own (long quiet, Android). Keep listening unless we
    // stopped it, it failed, or the turn ran out of time.
    if (!stopping && !errored && (manual || restarts < 3) && performance.now() - t0 < turnMs) {
      restarts++;
      carried = heard ? heard + ' ' : '';
      finalText = '';
      try { rec.start(); return; } catch { /* fall through */ }
    }
    ended = true;
    clearTimeout(endTimer); clearTimeout(maxTimer);
    const t = (heard || finalText).trim();
    if (t) cb.onFinal({ text: t, language: rec.lang, engine: 'browser' });
    else if (!errored) cb.onError('Kuch sunai nahi diya — dobara boliye.');
    cb.onEnd();
  };
  try { rec.start(); } catch (e) { cb.onError('Could not start microphone: ' + e.message); cb.onEnd(); }
  return {
    stop,
    abort() { stopping = true; clearTimeout(endTimer); clearTimeout(maxTimer); ended = true; try { rec.abort(); } catch {} cb.onEnd(); },
  };
}

function listenSarvam(lang, cb, manual = false) {
  let recorder;
  let stream;
  let chunks = [];
  let aborted = false;
  let timer;
  let level = null;
  const ctrl = {
    stop() { clearTimeout(timer); if (recorder?.state === 'recording') recorder.stop(); },
    abort() { aborted = true; ctrl.stop(); },
  };
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then((s) => {
    stream = s;
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      level?.stop();
      if (aborted) { cb.onEnd(); return; }
      cb.onInterim('…');
      try {
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 2000) throw new Error('Kuch sunai nahi diya — dobara boliye.');
        const wav = await toWav16k(blob);
        // English speech is usually code-mixed: let Sarvam detect it rather than force en-IN
        const code = lang && lang !== 'auto' && lang !== 'en-IN' ? lang : 'unknown';
        const res = await fetch('/api/stt?lang=' + encodeURIComponent(code), { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: wav });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error?.message || 'Speech service error');
        if (!data.transcript?.trim()) throw new Error('Kuch sunai nahi diya — dobara boliye.');
        if (aborted) { cb.onEnd(); return; } // closed while the words were being read
        cb.onFinal({ text: data.transcript.trim(), language: data.language, english: data.english, engine: 'sarvam', provider: data.provider });
      } catch (e) {
        cb.onError(e.message);
      }
      cb.onEnd();
    };
    recorder.start();
    cb.onInterim('');
    if (!manual) level = watchSilence(stream, () => ctrl.stop());
    timer = setTimeout(() => ctrl.stop(), manual ? MANUAL_MAX_MS : MAX_TURN_MS);
  }).catch((e) => {
    cb.onError(e.name === 'NotAllowedError'
      ? 'Microphone ki permission nahi mili. Browser settings mein allow karein, ya type karein.'
      : 'Microphone start nahi hua: ' + e.message);
    cb.onEnd();
  });
  return ctrl;
}

// Live: mic audio goes to our server as it is spoken (server/stream.js relays it to Sarvam's
// realtime engine), words appear while talking, and the final text arrives a few hundred ms
// after the pause instead of after an upload. If the stream cannot start or breaks, the audio
// already captured here is sent the old way (/api/stt), so the turn is never lost.
function listenStream(lang, cb, manual = false) {
  let ws;
  let stream;
  let ac;
  let node;
  let level = null;
  let timer;
  let aborted = false;
  let stopped = false;
  let finished = false;
  let heard = '';
  let rate = 16000;
  const pcm = []; // Int16Array chunks at 16 kHz, kept for the fallback
  const code = lang && lang !== 'auto' && lang !== 'en-IN' ? lang : 'auto';

  const release = () => {
    clearTimeout(timer);
    level?.stop();
    try { node?.disconnect(); } catch {}
    ac?.close().catch(() => {});
    stream?.getTracks().forEach((t) => t.stop());
  };
  const done = (fn) => { if (finished) return; finished = true; release(); try { ws?.close(); } catch {} fn?.(); cb.onEnd(); };
  const fallback = async () => {
    if (finished) return;
    finished = true;
    release();
    try { ws?.close(); } catch {}
    if (aborted) { cb.onEnd(); return; }
    try {
      const n = pcm.reduce((a, c) => a + c.length, 0);
      if (n < 16000 * 0.3) throw new Error('Kuch sunai nahi diya — dobara boliye.');
      cb.onInterim(heard || '…');
      const res = await fetch('/api/stt?lang=' + encodeURIComponent(code === 'auto' ? 'unknown' : code), { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: wavFromPcm(pcm, n) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || 'Speech service error');
      if (!data.transcript?.trim()) throw new Error('Kuch sunai nahi diya — dobara boliye.');
      if (!aborted) cb.onFinal({ text: data.transcript.trim(), language: data.language, english: data.english, engine: 'sarvam', provider: data.provider });
    } catch (e) {
      cb.onError(e.message);
    }
    cb.onEnd();
  };
  const ctrl = {
    stop() {
      if (stopped || finished) return;
      stopped = true;
      release();
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'end' }));
        cb.onInterim(heard || '…');
        timer = setTimeout(fallback, 5000); // the final never came
      } else fallback();
    },
    abort() { aborted = true; done(); },
  };

  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}/api/stt/stream?lang=${encodeURIComponent(code)}`);
  ws.binaryType = 'arraybuffer';
  ws.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m.type === 'partial') { heard = m.text; if (!stopped) cb.onInterim(heard); }
    else if (m.type === 'final') {
      clearTimeout(timer);
      if (!m.text) { if (pcm.length && !heard) done(() => cb.onError('Kuch sunai nahi diya — dobara boliye.')); else fallback(); return; }
      done(() => !aborted && cb.onFinal({ text: m.text, language: m.language || lang, engine: 'sarvam', provider: 'Sarvam saaras:v4 · live' }));
    } else if (m.type === 'error') {
      // a refusal (rate limit) is final; anything else falls back to the upload path
      if (/limit|tez/i.test(m.message)) done(() => cb.onError(m.message));
      else if (stopped) fallback();
      else { try { ws.close(); } catch {} }
    }
  };
  ws.onclose = () => { if (!finished && stopped) fallback(); };

  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }).then((s) => {
    if (aborted) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s;
    ac = new AudioContext();
    rate = ac.sampleRate;
    const src = ac.createMediaStreamSource(stream);
    // ScriptProcessor is old but needs no extra module file and runs everywhere we ship
    node = ac.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => {
      if (stopped || finished) return;
      const chunk = to16k(e.inputBuffer.getChannelData(0), rate);
      pcm.push(chunk);
      if (ws.readyState === WebSocket.OPEN) ws.send(chunk.buffer);
    };
    src.connect(node);
    node.connect(ac.destination); // silent: the output buffer is left empty
    cb.onInterim('');
    if (!manual) level = watchSilence(stream, () => ctrl.stop(), () => heard);
    timer = setTimeout(() => ctrl.stop(), manual ? MANUAL_MAX_MS : MAX_TURN_MS);
  }).catch((e) => {
    done(() => cb.onError(e.name === 'NotAllowedError'
      ? 'Microphone ki permission nahi mili. Browser settings mein allow karein, ya type karein.'
      : 'Microphone start nahi hua: ' + e.message));
  });
  return ctrl;
}

// Float samples at the device rate -> 16 kHz 16-bit, averaging each window (a cheap low-pass)
function to16k(input, rate) {
  const ratio = rate / 16000;
  const out = new Int16Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * ratio);
    const b = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b; j++) sum += input[j];
    const v = Math.max(-1, Math.min(1, sum / Math.max(1, b - a)));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

function wavFromPcm(chunks, n) {
  const out = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, 16000, true); out.setUint32(28, 32000, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  w(36, 'data'); out.setUint32(40, n * 2, true);
  let o = 44;
  for (const c of chunks) for (let i = 0; i < c.length; i++, o += 2) out.setInt16(o, c[i], true);
  return new Blob([out], { type: 'audio/wav' });
}

// End the turn on a real pause, not a breath. The loudness threshold follows the room
// (a shop has a fan, traffic, a TV), measured in the first moments before speech. A short
// start ("do sau...") gets more time, since the rest of the sentence is usually coming.
function watchSilence(stream, onSilence, words = () => '') {
  try {
    const ac = new AudioContext();
    const src = ac.createMediaStreamSource(stream);
    const an = ac.createAnalyser();
    an.fftSize = 1024;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    const t0 = performance.now();
    let floor = 4;
    let spokeAt = 0;
    let speechMs = 0;
    let quietSince = t0;
    let last = t0;
    let lastWords = '';
    let wordsAt = t0;
    const iv = setInterval(() => {
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += (v - 128) ** 2;
      const rms = Math.sqrt(sum / buf.length);
      const now = performance.now();
      const dt = now - last; last = now;
      if (!spokeAt && now - t0 < 600) floor = Math.max(floor, rms); // room noise before speech
      const loud = rms > Math.max(6, floor * 2.2);
      // A loud room (fan, TV, other talk) can keep the level up after the shopkeeper is done.
      // Once live words exist and stop changing, that is the end of the turn too.
      const w = words();
      if (w !== lastWords) { lastWords = w; wordsAt = now; }
      if (w && spokeAt && now - wordsAt > pauseFor(w) + 800) { clearInterval(iv); onSilence(); return; }
      if (loud) { spokeAt ||= now; speechMs += dt; quietSince = now; return; }
      if (!spokeAt) { if (now - t0 > WAIT_FOR_SPEECH_MS) { clearInterval(iv); onSilence(); } return; }
      // live words, when we have them, say whether the sentence is finished ("…aur")
      // no live words yet (upload path, or still decoding): a short start gets more time
      const need = words() ? pauseFor(words()) : speechMs < 1200 ? PAUSE_MORE_MS : PAUSE_DONE_MS;
      if (now - quietSince > need) { clearInterval(iv); onSilence(); }
    }, 100);
    return { stop() { clearInterval(iv); ac.close().catch(() => {}); } };
  } catch {
    return { stop() {} };
  }
}

async function toWav16k(blob) {
  const arr = await blob.arrayBuffer();
  const ac = new AudioContext();
  const decoded = await ac.decodeAudioData(arr);
  ac.close().catch(() => {});
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  const pcm = rendered.getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const w = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  w(36, 'data'); out.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    out.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([out], { type: 'audio/wav' });
}

// ----------------------------------------------------------------- output

// Counter mode's "saved": a short soft tick instead of reading the sale out. Quiet enough
// for a shop, and done in 90 ms so the mic can open again at once.
let tickCtx = null;
export function tick() {
  try {
    tickCtx ||= new AudioContext();
    const t = tickCtx.currentTime;
    const o = tickCtx.createOscillator();
    const g = tickCtx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(880, t);
    o.frequency.exponentialRampToValueAtTime(1320, t + 0.06);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g).connect(tickCtx.destination);
    o.start(t);
    o.stop(t + 0.1);
  } catch { /* no audio: the vibration still says it */ }
}

let currentAudio = null;
let currentFetch = null;

export function stopSpeaking() {
  currentFetch?.abort(); currentFetch = null;
  if (currentAudio) { currentAudio.pause(); currentAudio.removeAttribute('src'); currentAudio = null; }
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

// "₹1,500" is read as "1,500 rupaye" (Hindi word order), dashes become pauses.
function forSpeech(text, lang) {
  const word = lang.startsWith('hi') ? 'रुपये' : 'rupees';
  return String(text)
    .replace(/−?₹\s?(\d+(?:,\d+)*(?:\.\d+)?)/g, (_, n) => `${n} ${word}`)
    .replace(/₹/g, ` ${word} `)
    .replace(/\s*—\s*/g, ', ');
}

// Plays an MP3 response as it arrives (MediaSource), so Munshi starts talking
// on the first bytes; falls back to playing the whole file once downloaded.
async function playStream(res, onStart) {
  const type = res.headers.get('content-type') || 'audio/mpeg';
  const audio = new Audio();
  currentAudio = audio;
  const started = new Promise((r) => { audio.onplaying = () => { onStart?.(); r(); }; });
  const ended = new Promise((r) => { audio.onended = r; audio.onerror = r; });
  if (window.MediaSource?.isTypeSupported?.(type) && res.body) {
    const ms = new MediaSource();
    audio.src = URL.createObjectURL(ms);
    await new Promise((r) => ms.addEventListener('sourceopen', r, { once: true }));
    const sb = ms.addSourceBuffer(type);
    const reader = res.body.getReader();
    let playing = false;
    for (;;) {
      const { done, value } = await reader.read();
      if (done || currentAudio !== audio) break;
      if (sb.updating) await new Promise((r) => sb.addEventListener('updateend', r, { once: true }));
      sb.appendBuffer(value);
      await new Promise((r) => sb.addEventListener('updateend', r, { once: true }));
      if (!playing) { playing = true; audio.play().catch(() => {}); }
    }
    if (ms.readyState === 'open') { try { ms.endOfStream(); } catch {} }
  } else {
    audio.src = URL.createObjectURL(await res.blob());
    audio.play().catch(() => {});
  }
  await Promise.race([ended, started.then(() => ended)]);
}

/** Speak text. Resolves when finished (or immediately if nothing can speak). */
export async function say(text, { lang = 'hi-IN', useSarvam = false, onStart, onEnd } = {}) {
  stopSpeaking();
  const clean = forSpeech(text, lang);
  if (useSarvam) {
    try {
      const ctrl = new AbortController();
      currentFetch = ctrl;
      const res = await fetch('/api/tts', { method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: clean, language: lang }) });
      if (res.ok) {
        await playStream(res, onStart);
        if (currentFetch === ctrl) currentFetch = null;
        currentAudio = null;
        onEnd?.();
        return;
      }
    } catch (e) {
      if (e.name === 'AbortError') { onEnd?.(); return; } // interrupted by newer speech
      /* otherwise fall through to the browser voice */
    }
  }
  if (!window.speechSynthesis) { onEnd?.(); return; }
  await new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = lang;
    const voices = speechSynthesis.getVoices();
    // prefer a male Indian voice for Munshi when the device has one
    const local = voices.filter((x) => x.lang === lang || x.lang?.startsWith(lang.split('-')[0]));
    const v = local.find((x) => /male|madhur|hemant|prabhat|rishi|ravi/i.test(x.name) && !/female/i.test(x.name)) || local[0];
    if (v) u.voice = v;
    u.rate = 1.05;
    u.pitch = 0.9;
    let done = false;
    const finish = () => { if (done) return; done = true; clearTimeout(guard); onEnd?.(); resolve(); };
    // Some browsers never fire onend (no voice installed, background tab).
    const guard = setTimeout(finish, Math.min(20000, 2500 + clean.length * 90));
    u.onstart = () => onStart?.();
    u.onend = u.onerror = finish;
    speechSynthesis.speak(u);
  });
}
