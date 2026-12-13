// Live speech: the browser streams raw mic audio here over a WebSocket, and we relay it to
// Sarvam's realtime speech-to-text. Words come back while the shopkeeper is still talking,
// and the final text is ready the moment they stop: no upload-then-wait after the pause.
// The Sarvam key never leaves the server.
//
//   browser -> us : binary frames, 16 kHz mono 16-bit PCM; text {"type":"end"} when done
//   us -> browser : {"type":"ready"} {"type":"partial","text"} {"type":"final","text","language"}
//                   {"type":"error","message"} and then the socket closes
//
// Sarvam realtime API: wss://api.sarvam.ai/speech-to-text-realtime/ws (sarvamai SDK types,
// checked 10 Dec 2026). Client sends {"event":"audio_input","audio":<base64>} and
// {"event":"end"}; server sends session.begin, transcript.partial, transcript.final,
// session.end and error.

import { WebSocketServer, WebSocket } from 'ws';
import { sarvamConfigured } from './speech.js';

const URL_RT = (process.env.SARVAM_WS_URL || 'wss://api.sarvam.ai') + '/speech-to-text-realtime/ws';
const MODEL = process.env.SARVAM_STT_MODEL || 'saaras:v4';
const MAX_SECONDS = 40; // a turn is at most 30 s on the client; this is the hard stop
const MAX_FRAME = 16000; // Sarvam's per-frame cap on stream_type=fast
const LANGS = new Set(['hi-IN', 'en-IN', 'ta-IN', 'auto']);

/**
 * Attach the /api/stt/stream WebSocket endpoint to an http server.
 * @param {import('node:http').Server} server
 * @param {{ allow(req): string|null, keyterms(): string[] }} hooks allow() returns an error
 *   message to refuse (cross-site, rate limit), or null to accept.
 */
export function attachSpeechStream(server, hooks) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    let pathname;
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch { pathname = ''; }
    if (pathname !== '/api/stt/stream') { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const refused = !sarvamConfigured() ? 'Live Sarvam speech is off on this server' : hooks.allow(req);
      if (refused) { fail(ws, refused); return; }
      relay(ws, req, hooks.keyterms());
    });
  });
  return wss;
}

/**
 * Noise makes the recogniser loop: "that is a great image that is a great image that is ...".
 * A phrase of 1-8 words said three or more times in a row is kept once. A shopkeeper repeats a
 * word twice ("do do kilo") but not three times, so real speech is left alone.
 */
export function collapseRepeats(text) {
  let w = String(text || '').split(' ').filter(Boolean);
  for (let n = 1; n <= 8; n++) {
    const out = [];
    for (let i = 0; i < w.length;) {
      let k = 1;
      while (i + (k + 1) * n <= w.length && w.slice(i, i + n).join(' ') === w.slice(i + k * n, i + (k + 1) * n).join(' ')) k++;
      if (k >= 3) { out.push(...w.slice(i, i + n)); i += k * n; } else { out.push(w[i]); i++; }
    }
    w = out;
  }
  return w.join(' ');
}

function fail(ws, message) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'error', message }));
    ws.close(1011, 'error');
  }
}

function relay(client, req, keyterms) {
  const q = new URL(req.url, 'http://localhost').searchParams;
  const lang = LANGS.has(q.get('lang')) ? q.get('lang') : 'auto';
  const params = new URLSearchParams({
    model: MODEL,
    language_code: lang,
    // Voice Lab can try codemix (English words stay in Latin script) and the slower, steadier
    // balanced stream. Anything else falls back to the defaults.
    stream_type: q.get('stream') === 'balanced' ? 'balanced' : 'fast',
    encoding: 'linear16',
    sample_rate: '16000',
    mode: q.get('mode') === 'codemix' ? 'codemix' : 'transcribe',
  });
  // keyterms bias the recogniser towards this shop's customer names (saaras:v4, up to 50)
  if (keyterms.length) params.set('keyterms', JSON.stringify(keyterms.slice(0, 50)));
  const up = new WebSocket(`${URL_RT}?${params}`, { headers: { 'Api-Subscription-Key': process.env.SARVAM_API_KEY } });

  const finals = []; // one per utterance, in order
  let language = lang === 'auto' ? null : lang;
  let partial = '';
  let done = false;
  const pending = []; // audio that arrived before Sarvam accepted the session
  const send = (m) => client.readyState === WebSocket.OPEN && client.send(JSON.stringify(m));
  const joined = (list) => collapseRepeats(list.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim());
  const finish = (err) => {
    if (done) return;
    done = true;
    clearTimeout(hardStop);
    if (err) send({ type: 'error', message: err });
    else send({ type: 'final', text: joined([...finals, partial]), language });
    try { client.close(1000); } catch {}
    try { up.close(); } catch {}
  };
  const endUpstream = () => {
    if (up.readyState === WebSocket.OPEN) up.send(JSON.stringify({ event: 'end' }));
    else { finish(finals.length ? null : 'Speech service did not start'); return; }
    // if Sarvam never closes, answer with what we have
    setTimeout(() => finish(), 4000).unref?.();
  };
  const hardStop = setTimeout(endUpstream, MAX_SECONDS * 1000);
  const forward = (buf) => {
    for (let i = 0; i < buf.length; i += MAX_FRAME) {
      up.send(JSON.stringify({ event: 'audio_input', audio: buf.subarray(i, i + MAX_FRAME).toString('base64') }));
    }
  };

  up.on('open', () => { send({ type: 'ready' }); for (const b of pending.splice(0)) forward(b); });
  up.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (process.env.MUNSHI_STREAM_DEBUG) console.error('[sarvam]', JSON.stringify(m));
    if (m.language) language = m.language;
    if (m.event === 'transcript.partial') {
      partial = m.text || '';
      send({ type: 'partial', text: joined([...finals, partial]) });
    } else if (m.event === 'transcript.final') {
      finals[m.utterance_idx ?? finals.length] = (m.text || '').trim();
      partial = '';
      send({ type: 'partial', text: joined(finals) });
    } else if (m.event === 'error') {
      const why = m.code === 'invalid_subscription_key' ? 'Sarvam API key rejected' : m.message || m.code;
      if (m.is_fatal) finish(`Speech service: ${why}`);
    } else if (m.event === 'session.end') {
      finish();
    }
  });
  up.on('unexpected-response', (_r, res) => finish(`Speech service refused the stream (${res.statusCode})`));
  up.on('close', (code, reason) => finish(code === 1000 || finals.length ? null : `Speech service closed (${code} ${reason})`));
  up.on('error', (e) => finish(`Could not reach speech service: ${e.message}`));

  client.on('message', (data, isBinary) => {
    if (done) return;
    if (isBinary) {
      const buf = Buffer.from(data);
      if (up.readyState === WebSocket.OPEN) forward(buf);
      else if (up.readyState === WebSocket.CONNECTING && pending.length < 200) pending.push(buf);
      return;
    }
    let m;
    try { m = JSON.parse(data.toString()); } catch { return; }
    if (m.type === 'end') endUpstream();
  });
  client.on('close', () => { if (!done) { done = true; clearTimeout(hardStop); try { up.close(); } catch {} } });
}
