// Sarvam AI speech layer (optional). Keys stay on the server; the browser
// never sees them. If SARVAM_API_KEY is not set these functions throw a
// KeyNotSet error and the UI falls back to the browser's speech engine or
// typed input — clearly labelled as such.

const BASE = process.env.SARVAM_BASE_URL || 'https://api.sarvam.ai';
// Current models per docs.sarvam.ai (checked 30 Nov 2026). Overridable via env.
const STT_MODEL = process.env.SARVAM_STT_MODEL || 'saaras:v4';
const STT_MODE = process.env.SARVAM_STT_MODE || 'transcribe'; // transcribe | codemix | translit | translate
const TTS_MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash';
const TTS_SPEAKER = process.env.SARVAM_TTS_SPEAKER || ''; // empty = model default (shubh_enhi_ads on v4-flash)

export class SpeechError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export const sarvamConfigured = () => Boolean(process.env.SARVAM_API_KEY);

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

export async function speak(text, language = 'hi-IN') {
  const k = key();
  const r = await call('/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': k, 'content-type': 'application/json' },
    body: JSON.stringify({
      text: String(text).slice(0, 2400),
      language_code: language,
      model: TTS_MODEL,
      ...(TTS_SPEAKER ? { speaker: TTS_SPEAKER } : {}),
    }),
  });
  const audio = r.audios?.[0];
  if (!audio) throw new SpeechError('provider_error', 'Speech service returned no audio');
  return { audio_base64: audio, mime: 'audio/wav' };
}
