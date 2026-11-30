// First call to Sarvam speech-to-text.
// Usage: node scripts/sarvam-stt-check.mjs [audio.wav]
// Reads SARVAM_API_KEY from .env / the environment. Never prints the key.
import '../server/env.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SarvamAIClient } from 'sarvamai';

if (!process.env.SARVAM_API_KEY) {
  console.error('SARVAM_API_KEY not set — add it to .env first.');
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || path.join(here, 'sample-hi.wav');
const client = new SarvamAIClient({ apiSubscriptionKey: process.env.SARVAM_API_KEY });

// MUNSHI's parser reads Devanagari and Roman Hinglish, so compare the modes that matter.
for (const mode of ['transcribe', 'codemix', 'translit']) {
  const t0 = Date.now();
  try {
    const res = await client.speechToText.transcribe({
      file: fs.createReadStream(file),
      model: 'saaras:v4',
      mode,
      language_code: 'unknown',
      keyterms: ['Ramesh', 'Mohan', 'Suresh', 'udhaar'],
    });
    console.log(`${mode.padEnd(10)} ${Date.now() - t0}ms  [${res.language_code} p=${res.language_probability ?? '-'}]  ${res.transcript}`);
  } catch (e) {
    console.log(`${mode.padEnd(10)} ERROR ${e.statusCode ?? ''} ${e.body ? JSON.stringify(e.body) : e.message}`);
  }
}
