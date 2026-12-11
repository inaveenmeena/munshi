// Audio round trip for Samajh: speak each labelled sentence with Sarvam text-to-speech, send
// that audio through Sarvam speech-to-text, and keep what comes back. The transcripts carry the
// real errors of the speech step (spellings, script, digits, dropped words), so scoring them
// tests Samajh the way the app uses it. Needs SARVAM_API_KEY; each sentence is two paid calls.
//
//   node --env-file=.env scripts/synth/roundtrip.js [--in test/fixtures/samajh-fresh.jsonl]
//        [--voice vipul_hi_social] [--model bulbul:v3] [--pace 1.3] [--limit 0] [--out name]
//        [--lang hi-IN] [--mode transcribe|codemix] [--terms shop|old|none] [--replay <dir with audio/>]
// --replay reuses audio saved by an earlier run, so speech-to-text settings can be compared on the
// same recordings and only the speech-to-text calls are paid.
//   then: node scripts/synth/score.js --dir data/synth/roundtrip/<voice> --split test
//
// Results are cached per voice, so a rerun only pays for sentences not done yet.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CUSTOMERS, PRODUCTS } from './lexicon.js';

const get = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const input = get('in', 'test/fixtures/samajh-fresh.jsonl');
const voice = get('voice', process.env.SARVAM_TTS_SPEAKER || 'vipul_hi_social');
const limit = Number(get('limit', 0));
// speech.js reads the voice and pace when it loads, so set them first
process.env.SARVAM_TTS_SPEAKER = voice;
process.env.SARVAM_TTS_PACE = get('pace', process.env.SARVAM_TTS_PACE || '1.3');
if (get('model')) process.env.SARVAM_TTS_MODEL = get('model'); // voices belong to a model: ishita is bulbul:v3
if (get('mode')) process.env.SARVAM_STT_MODE = get('mode');
const lang = get('lang', 'hi-IN'); // what the app sends for a Hindi speaker
const replay = get('replay');
const { speakStream, transcribe, sarvamConfigured, shopKeyterms } = await import('../../server/speech.js');

if (!sarvamConfigured()) { console.error('SARVAM_API_KEY is not set (run with --env-file=.env)'); process.exit(1); }

const outDir = join('data/synth/roundtrip', get('out', voice).replace(/[^\w-]/g, '_'));
mkdirSync(join(outDir, 'audio'), { recursive: true });
const outFile = join(outDir, 'test.jsonl');
const done = new Map(existsSync(outFile)
  ? readFileSync(outFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((r) => [r.id, r]) : []);

// The app biases recognition with the shop's names; do the same
const termsKind = get('terms', 'shop');
const keyterms = termsKind === 'none' ? []
  : termsKind === 'old' ? [...CUSTOMERS.map((c) => c.name), 'udhaar', 'baaki', 'jama', 'galla'].slice(0, 50) // before this change
    : shopKeyterms(CUSTOMERS, PRODUCTS);

let rows = readFileSync(input, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
if (limit) rows = rows.slice(0, limit);

async function bytes(stream) {
  const chunks = [];
  for await (const c of stream) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks);
}

let fresh = 0, failed = 0;
for (const r of rows) {
  if (done.has(r.id)) continue;
  try {
    let audio;
    if (replay) audio = readFileSync(join(replay, 'audio', `${r.id}.mp3`));
    else audio = await bytes((await speakStream(r.text, 'hi-IN')).stream);
    writeFileSync(join(outDir, 'audio', `${r.id}.mp3`), audio);
    // Sarvam limits calls per minute: wait and retry instead of stopping
    let heard;
    for (let wait = 15000; ; wait *= 2) {
      try { heard = await transcribe(audio, 'audio/mpeg', lang, keyterms); break; } catch (e) {
        if (!/rate limit/.test(e.message) || wait > 120000) throw e;
        console.error(`   rate limit, waiting ${wait / 1000}s`);
        await new Promise((ok) => setTimeout(ok, wait));
      }
    }
    done.set(r.id, { ...r, split: 'test', text: heard.transcript, meta: { ...r.meta, spoken: r.meta.spoken || r.text, asr: heard.provider, lang: heard.language, terms: termsKind } });
    fresh++;
    console.log(`${r.text}\n   -> ${heard.transcript}`);
  } catch (e) {
    failed++;
    console.error(`skip ${r.id}: ${e.message}`);
    if (/rejected|credits|rate limit/.test(e.message)) break; // no point continuing
  }
  writeFileSync(outFile, [...done.values()].map((x) => JSON.stringify(x)).join('\n') + '\n');
}
console.log(`\n${fresh} new, ${done.size} total, ${failed} failed -> ${outFile}`);
