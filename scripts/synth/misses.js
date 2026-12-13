// Re-run the Voice Lab misses through today's Samajh (rules only, demo shop), so each fix shows
// which real recognizer outputs it now reads right. Misses come from Voice Lab's "Misses" download.
//
//   node scripts/synth/misses.js [data/voice-lab/misses.jsonl]
import { readFileSync } from 'node:fs';
import { openDb } from '../../server/db.js';
import { fillDemo } from '../../server/demoData.js';
import { understandBest } from '../../server/understand.js';
import { TASKS, decide, score } from '../../web/src/voice-lab/cases.js';

const path = process.argv[2] || 'data/voice-lab/misses.jsonl';
const rows = readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const db = openDb(':memory:', { seed: false });
fillDemo(db);
const tally = {};
for (const m of rows) {
  const task = TASKS.find((t) => t.id === m.task);
  if (!task) continue;
  const result = await understandBest(db, { text: m.text, alternatives: m.alternatives || [], context: {}, useLlm: false });
  const now = score(task.expect, decide(result)).verdict;
  tally[now] = (tally[now] || 0) + 1;
  console.log(`${now === 'match' ? '✓' : now === 'held' ? '·' : '✗'} ${m.task} ${m.verdict} → ${now.padEnd(6)} ${m.text}`);
}
console.log(`\n${rows.length} misses now:`, tally);
