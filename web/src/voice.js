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
 */
export function listen(engine, lang, cb) {
  if (engine === 'browser') return listenBrowser(lang, cb);
  if (engine === 'sarvam') return listenSarvam(lang, cb);
  cb.onError('Live speech not available here. Please type, or use a Demo phrase.');
  cb.onEnd();
  return { stop() {}, abort() {} };
}

function listenBrowser(lang, cb) {
  const rec = new SR();
  rec.lang = lang || 'hi-IN';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = '';
  let ended = false;
  let errored = false;
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    cb.onInterim(finalText + interim);
  };
  rec.onerror = (e) => {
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
    ended = true;
    const t = finalText.trim();
    if (t) cb.onFinal({ text: t, language: rec.lang, engine: 'browser' });
    else if (!errored) cb.onError('Kuch sunai nahi diya — dobara boliye.');
    cb.onEnd();
  };
  try { rec.start(); } catch (e) { cb.onError('Could not start microphone: ' + e.message); cb.onEnd(); }
  const timer = setTimeout(() => { try { rec.stop(); } catch {} }, 15000);
  return {
    stop() { clearTimeout(timer); try { rec.stop(); } catch {} },
    abort() { clearTimeout(timer); ended = true; try { rec.abort(); } catch {} cb.onEnd(); },
  };
}

function listenSarvam(lang, cb) {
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
        const code = lang && lang !== 'auto' ? lang : 'unknown';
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
    level = watchSilence(stream, () => ctrl.stop());
    timer = setTimeout(() => ctrl.stop(), 15000);
  }).catch((e) => {
    cb.onError(e.name === 'NotAllowedError'
      ? 'Microphone ki permission nahi mili. Browser settings mein allow karein, ya type karein.'
      : 'Microphone start nahi hua: ' + e.message);
    cb.onEnd();
  });
  return ctrl;
}

// Stop recording after ~1.2 s of quiet once the person has started speaking
// (long enough for a mid-sentence pause, short enough to feel quick).
function watchSilence(stream, onSilence) {
  try {
    const ac = new AudioContext();
    const src = ac.createMediaStreamSource(stream);
    const an = ac.createAnalyser();
    an.fftSize = 1024;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    let spoke = false;
    let quietSince = performance.now();
    const iv = setInterval(() => {
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      const now = performance.now();
      if (peak > 14) { spoke = true; quietSince = now; }
      else if (spoke && now - quietSince > 1200) { clearInterval(iv); onSilence(); }
    }, 120);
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
