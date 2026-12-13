import { hindiNumberWords } from './nlu/numbers.js';
// Sarvam AI speech layer (optional). Keys stay on the server; the browser
// never sees them. If SARVAM_API_KEY is not set these functions throw a
// KeyNotSet error and the UI falls back to the browser's speech engine or
// typed input — clearly labelled as such.

const BASE = process.env.SARVAM_BASE_URL || 'https://api.sarvam.ai';
// Current models per docs.sarvam.ai (checked 30 Nov 2026). Overridable via env.
const STT_MODEL = process.env.SARVAM_STT_MODEL || 'saaras:v4';
const STT_MODE = process.env.SARVAM_STT_MODE || 'transcribe'; // transcribe | codemix | translit | translate
const TTS_MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash';
// Munshi's voice: Sarvam persona chosen by ear from ~40 auditioned Hindi voices.
// Pace is set so a typical line plays at "counter pace" (~5 syllables/s): quick
// enough for a rush at the shop, still clear. All three are overridable via env.
const TTS_SPEAKER = process.env.SARVAM_TTS_SPEAKER || 'vipul_hi_social';
const TTS_PACE = Number(process.env.SARVAM_TTS_PACE || 1.15); // 0.5–2.0
const TTS_PITCH = Number(process.env.SARVAM_TTS_PITCH || 0); // -0.5 (deeper) – 0.5

export class SpeechError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export const sarvamConfigured = () => Boolean(process.env.SARVAM_API_KEY);

// Words the recogniser should expect at this counter (Sarvam keyterms, max 50): the ledger words,
// how people pay, then the shop's customers and items. Without them "Parle-G" comes back "पालेगी".
const LEDGER_WORDS = ['udhaar', 'baaki', 'jama', 'galla', 'hisaab', 'UPI', 'Paytm', 'PhonePe', 'GPay', 'nakad'];
export function shopKeyterms(customers = [], products = [], max = 50) {
  const out = [];
  const seen = new Set();
  const add = (w) => {
    const t = String(w || '').trim().slice(0, 64);
    if (t && !seen.has(t.toLowerCase()) && out.length < max) { seen.add(t.toLowerCase()); out.push(t); }
  };
  LEDGER_WORDS.forEach(add);
  // Customers and items take turns, so neither crowds the other out at the cap. Customers seen
  // most recently go first: they are the names said at the counter today.
  const people = [...customers].sort((a, b) => String(b.last_activity || '').localeCompare(String(a.last_activity || '')));
  for (let i = 0; i < Math.max(people.length, products.length); i++) {
    if (people[i]) add(people[i].name);
    if (products[i]) add(String(products[i].name).split(' (')[0]);
  }
  return out;
}

function key() {
  if (!sarvamConfigured()) throw new SpeechError('key_not_set', 'SARVAM_API_KEY not set — live Sarvam speech is off', 503);
  return process.env.SARVAM_API_KEY;
}

async function call(path, init, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(BASE + path, { ...init, signal: ctrl.signal });
    const body = await res.text();
    if (!res.ok) {
      const why = res.status === 403 ? 'API key rejected' : res.status === 402 ? 'Sarvam credits used up' : res.status === 429 ? 'Sarvam rate limit hit' : `failed (${res.status})`;
      throw new SpeechError('provider_error', `Sarvam ${path}: ${why}. ${body.slice(0, 160)}`, 502);
    }
    return JSON.parse(body);
  } catch (e) {
    if (e instanceof SpeechError) throw e;
    if (e.name === 'AbortError') throw new SpeechError('timeout', 'Speech service took too long', 504);
    throw new SpeechError('network', `Could not reach speech service: ${e.message}`, 502);
  } finally {
    clearTimeout(timer);
  }
}

// Languages the deterministic parser understands directly. Everything else is
// additionally translated to English for parsing (original transcript is kept).
const PARSER_NATIVE = new Set(['hi-IN', 'en-IN']);

/**
 * @param {Buffer} audio WAV (16 kHz mono recommended)
 * @param {string} language 'unknown' for auto-detect, or e.g. 'hi-IN', 'ta-IN'
 */
function sttForm(audio, contentType, fields) {
  const form = new FormData();
  form.append('file', new Blob([audio], { type: contentType }), contentType.includes('wav') ? 'speech.wav' : 'speech.webm');
  for (const [k, v] of Object.entries(fields)) if (v != null && v !== '') form.append(k, v);
  return form;
}

/**
 * @param {Buffer} audio WAV (16 kHz mono recommended, max 30 s)
 * @param {string} language 'unknown' for auto-detect, or e.g. 'hi-IN', 'ta-IN'
 * @param {string[]} keyterms customer/product names to bias recognition (max 50)
 */
export async function transcribe(audio, contentType = 'audio/wav', language = 'unknown', keyterms = []) {
  const k = key();
  const terms = keyterms.filter(Boolean).map((t) => String(t).slice(0, 64)).slice(0, 50);
  const r = await call('/speech-to-text', {
    method: 'POST', headers: { 'api-subscription-key': k },
    body: sttForm(audio, contentType, {
      model: STT_MODEL, mode: STT_MODE, language_code: language || 'unknown',
      keyterms: terms.length ? JSON.stringify(terms) : null,
    }),
  });
  const out = { transcript: r.transcript || '', language: r.language_code || language, provider: `Sarvam ${STT_MODEL} · ${STT_MODE}` };

  // Other Indian languages: also get an English rendering for the parser (same endpoint, mode=translate).
  if (out.transcript && out.language && !PARSER_NATIVE.has(out.language)) {
    try {
      const tr = await call('/speech-to-text', {
        method: 'POST', headers: { 'api-subscription-key': k },
        body: sttForm(audio, contentType, { model: STT_MODEL, mode: 'translate' }),
      });
      out.english = tr.transcript || '';
    } catch (e) {
      out.translate_error = e.message;
    }
  }
  return out;
}

/**
 * Streams Munshi's voice as MP3 from Sarvam's streaming endpoint, so playback
 * can start on the first bytes (~0.3 s) instead of after a full WAV (~1.4 s).
 * Returns a web ReadableStream of audio/mpeg.
 */
// Hindi replies: every whole number (₹ amounts, counts) is spelled out in Hindi before Sarvam reads
// it; left as digits, the voice can invent words such as "chauntalees" for 144.
// Times (3:26), decimals and phone-length numbers are left alone.
export function spellNumbers(text, language) {
  if (!String(language).startsWith('hi')) return String(text);
  return String(text).replace(/(?<![\d:.,])\d{1,3}(?:,\d{2,3})+(?!\.\d|[\d:]|,\d)|(?<![\d:.,])\d{1,9}(?![\d:.,]\d|\d)/g,
    (m) => hindiNumberWords(Number(m.replace(/,/g, ''))));
}

export async function speakStream(text, language = 'hi-IN') {
  text = spellNumbers(text, language);
  const k = key();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  let res;
  try {
    res = await fetch(BASE + '/text-to-speech/stream', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'api-subscription-key': k, 'content-type': 'application/json' },
      body: JSON.stringify({
        text: String(text).slice(0, 2400),
        language_code: language,
        model: TTS_MODEL,
        speaker: TTS_SPEAKER,
        // very short lines ("कितने रुपये?") sound rushed at counter pace, so slow them a little
        pace: String(text).length < 25 ? Math.min(TTS_PACE, 1.1) : TTS_PACE,
        pitch: TTS_PITCH,
        output_audio_codec: 'mp3',
        output_audio_bitrate: '64k',
      }),
    });
  } catch (e) {
    clearTimeout(timer);
    throw new SpeechError(e.name === 'AbortError' ? 'timeout' : 'network', e.name === 'AbortError' ? 'Speech service took too long' : `Could not reach speech service: ${e.message}`, e.name === 'AbortError' ? 504 : 502);
  }
  if (!res.ok || !res.body) {
    clearTimeout(timer);
    const body = await res.text().catch(() => '');
    const why = res.status === 403 ? 'API key rejected' : res.status === 402 ? 'Sarvam credits used up' : res.status === 429 ? 'Sarvam rate limit hit' : `failed (${res.status})`;
    throw new SpeechError('provider_error', `Sarvam TTS: ${why}. ${body.slice(0, 160)}`, 502);
  }
  // the timer only guards the connection; once audio flows, let it finish
  clearTimeout(timer);
  return { stream: res.body, type: res.headers.get('content-type') || 'audio/mpeg' };
}
