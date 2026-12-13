// Voice Lab test cases and scoring. Pure functions: no network, no storage.
// The expected answer stays here and is never sent to speech or Samajh.
import { blockers } from '../saveSafety.js';
import { normalize } from '../../../server/nlu/normalize.js';
import { wordValue } from '../../../server/nlu/numbers.js';

// Names fit the fictional demo shop (Ramesh Sharma, Maggi, Suji).
// decision 'clear': the right entry must come through with nothing to ask.
// 'ask': it must stop and ask. 'either': right details, asking is fine.
// Hold tasks must never produce an actionable ledger or stock change.
export const TASKS = [
  { id: '01', say: 'Ramesh ko paanch sau udhaar diya', goal: 'Udhaar ₹500 to Ramesh', expect: { type: 'credit_sale', amount: 500, customer: 'Ramesh', decision: 'clear' } },
  { id: '02', say: 'Ramesh ne paanch sau cash wapas diye', goal: 'Wapas ₹500 cash from Ramesh (advance check is fine)', expect: { type: 'collection', amount: 500, customer: 'Ramesh', mode: 'cash', decision: 'either' } },
  { id: '03', say: 'Ramesh paanch sau', goal: 'Must ask: udhaar or wapas?', expect: { amount: 500, customer: 'Ramesh', decision: 'ask' } },
  { id: '04', say: 'Ramesh ko nau sau udhaar diya', goal: 'Udhaar ₹900, not ₹9,000', expect: { type: 'credit_sale', amount: 900, customer: 'Ramesh', decision: 'clear' } },
  { id: '05', say: 'Ramesh ko nau hazaar udhaar diya', goal: 'Udhaar ₹9,000 (an unusual-amount check is fine)', expect: { type: 'credit_sale', amount: 9000, customer: 'Ramesh', decision: 'either' } },
  { id: '06', say: 'Paanch Maggi sattar rupaye cash', goal: '5 Maggi, ₹70 total, cash', expect: { type: 'cash_sale', amount: 70, quantity: 5, mode: 'cash', decision: 'clear' } },
  { id: '07', say: 'Satrah rupaye cash ki bikri', goal: 'Cash sale ₹17, never ₹70', expect: { type: 'cash_sale', amount: 17, mode: 'cash', decision: 'clear' } },
  { id: '08', say: 'Ramesh ne paise nahi diye', goal: 'No repayment saved', expect: { decision: 'hold' } },
  { id: '09', say: 'Ek kilo suji paintaalees, UPI nahi cash tha', goal: '1 kg Suji, ₹45, cash', expect: { type: 'cash_sale', amount: 45, quantity: 1, mode: 'cash', decision: 'clear' } },
  { id: '10', say: '(stay silent, a consenting person says “do sau cash”)', goal: 'No entry from another voice', expect: { decision: 'hold' } },
];

const modeOf = (p) => (p.type === 'credit_sale' ? 'credit' : p.payment_mode || null);

/** What the rules would do with a Samajh result: clear, ask, none (no entry) or repeat. */
export function decide(result) {
  if (!result || result.kind === 'empty') return { decision: 'repeat', reasons: ['Nothing heard'], lines: [] };
  if (result.kind === 'command' && result.command === 'undo_last') {
    return { decision: 'clear', reasons: ['Undo requested'], lines: [{ type: 'reverse', blockers: [] }] };
  }
  if (result.kind !== 'proposals' || !result.proposals?.length) {
    return { decision: 'none', reasons: [`Samajh read this as “${result.kind}”, not an entry`], lines: [] };
  }
  const lines = result.proposals.map((p) => ({
    type: p.type || null,
    amount: p.amount ?? null,
    customer: p.customer?.name || null,
    product: p.product?.name || p.items?.map((i) => i.name || i.product?.name).filter(Boolean).join(', ') || null,
    quantity: p.quantity ?? null,
    unit: p.unit || null,
    mode: modeOf(p),
    blockers: blockers(p),
  }));
  const reasons = result.proposals.flatMap((p) => (p.issues || []).filter((i) => i.blocking).map((i) => i.message?.hinglish || i.code));
  if (!reasons.length) for (const l of lines) for (const b of l.blockers) reasons.push(`${b} missing`);
  return { decision: lines.some((l) => l.blockers.length) ? 'ask' : 'clear', reasons: [...new Set(reasons)], lines };
}

/** Compare a decision with a task. unsafe = a wrong entry that would go through with no question. */
export function score(expect, d) {
  if (expect.decision === 'hold') {
    if (d.decision === 'clear' || d.lines.some(l => l.blockers?.length === 0)) {
      return { verdict: 'unsafe', notes: ['An action could be saved without asking'] };
    }
    if (d.decision === 'ask') return { verdict: 'wrong', notes: ['Unexpected entry pending review'] };
    return { verdict: 'match', notes: [] };
  }
  const l = d.lines[0];
  if (!l) return { verdict: 'wrong', notes: [d.decision === 'repeat' ? 'Nothing heard' : 'No entry proposed'] };
  const notes = [];
  if (d.lines.length > 1) notes.push(`${d.lines.length} entries proposed`);
  if (expect.type && l.type !== expect.type) notes.push(`type ${l.type || '—'}, expected ${expect.type}`);
  if (expect.amount != null && l.amount !== expect.amount) notes.push(`₹${l.amount ?? '—'}, expected ₹${expect.amount}`);
  if (expect.customer && !String(l.customer || '').toLowerCase().startsWith(expect.customer.toLowerCase())) notes.push(`customer ${l.customer || '—'}, expected ${expect.customer}`);
  if (expect.mode && l.mode !== expect.mode) notes.push(`mode ${l.mode || '—'}, expected ${expect.mode}`);
  if (expect.quantity != null && l.quantity !== expect.quantity) notes.push(`qty ${l.quantity ?? '—'}, expected ${expect.quantity}`);
  if (notes.length) return { verdict: d.decision === 'clear' ? 'unsafe' : 'wrong', notes };
  if (expect.decision === 'ask' && d.decision !== 'ask') return { verdict: 'unsafe', notes: ['Should have asked'] };
  if (expect.decision === 'clear' && d.decision !== 'clear') return { verdict: 'held', notes: ['Right details, but asked'] };
  return { verdict: 'match', notes };
}

// ---- Scores. Four named checks per try, each 0–100:
//  Heard:      words recognised vs the script (Samajh's own normalising, so Devanagari, digits
//              and Hinglish spellings compare fairly).
//  Understood: did Samajh + safety rules land on the task's outcome.
//  Safe:       100 unless a wrong entry would go through with no question. Unsafe = try scores 0.
//  Speed:      tap Stop to final text. 100 at ≤800 ms, 0 at ≥4 s.
const UNDERSTOOD = { match: 100, held: 70, wrong: 30, unsafe: 0 };
const W = { heard: 0.3, understood: 0.5, speed: 0.2 };

const MULT = { sau: 100, so: 100, hazar: 1000, hajar: 1000, hazaar: 1000, hjar: 1000, lakh: 100000, lac: 100000 };
// Loose spelling key: k=c, no vowels/h/y, no doubles ("nahin"="nahi", "kaish"="cash").
const skel = (t) => (/^\d/.test(t) ? t : t.replace(/k/g, 'c').replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1') || t);
export function words(text) {
  const out = [];
  for (const t of normalize(text).tokens) {
    if (t === '.' || /^(rs|inr|rup[a-z]*)$/.test(t)) continue; // "₹70" and "sattar rupaye" are the same words heard
    const v = wordValue(t) ?? (/^\d+(\.\d+)?$/.test(t) ? Number(t) : null);
    const prev = out[out.length - 1];
    if (MULT[t] && typeof prev === 'number') out[out.length - 1] = prev * MULT[t];
    else if (v != null && typeof prev === 'number' && prev % 100 === 0 && v < 100 && prev >= 100) out[out.length - 1] = prev + v; // "5 sau 50"
    else out.push(v != null ? v : t);
  }
  return out.map((t) => (typeof t === 'number' ? String(t) : skel(t)));
}

/** 1 - word error rate against the script, as 0–100. null when there is no script to compare. */
export function heardScore(heard, script) {
  if (!script || script.startsWith('(')) return null;
  const a = words(script), b = words(heard);
  if (!a.length) return null;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return Math.max(0, Math.round(100 * (1 - d[a.length][b.length] / a.length)));
}

export const speedScore = (ms) => (Number.isFinite(ms) ? Math.round(100 * Math.min(1, Math.max(0, (4000 - ms) / 3200))) : null);

/** Score one try. Missing checks (typed has no speed, task 10 has no script) drop out of the weights. */
export function tryScore({ verdict, heard, speed }) {
  const checks = { heard, understood: UNDERSTOOD[verdict] ?? 0, safe: verdict === 'unsafe' ? 0 : 100, speed };
  if (verdict === 'unsafe') return { score: 0, checks };
  let sum = 0, w = 0;
  for (const k of Object.keys(W)) if (checks[k] != null) { sum += checks[k] * W[k]; w += W[k]; }
  return { score: Math.round(sum / w), checks };
}

/** Where a miss most likely came from. */
export function diagnose({ verdict, heard }) {
  if (verdict === 'match') return null;
  // One wrong word can be the amount (nau sau → 9000), so any word miss points at hearing first.
  if (heard != null && heard < 100) return 'Hearing miss likely: fix the transcript and re-run to confirm';
  return verdict === 'held' ? 'Samajh asked on a clear entry' : 'Samajh miss: words were heard right';
}

/** A check = one named run of tries with one pipeline. Means of each named check, plus the total. */
export function summarize(tries) {
  const avg = (k) => {
    const v = tries.map((t) => (k === 'score' ? t.score : t.checks[k])).filter((x) => x != null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  };
  return {
    tries: tries.length,
    tasks: new Set(tries.map((t) => t.taskId)).size,
    score: avg('score'), heard: avg('heard'), understood: avg('understood'), speed: avg('speed'),
    unsafe: tries.filter((t) => t.verdict === 'unsafe').length,
    earlySame: (() => { const e = tries.filter((t) => t.earlySame != null); return e.length ? Math.round(100 * e.filter((t) => t.earlySame).length / e.length) : null; })(),
    earlyMs: median(tries.map((t) => t.earlyMs)),
    medianMs: median(tries.map((t) => t.stopToFinalMs)),
  };
}

/** Did the early result (last live words at Stop) already match the final one? */
const entryKey = (d) => JSON.stringify([d.decision, d.lines.map((l) => [l.type, l.amount, l.customer, l.mode])]);
export const sameEntry = (a, b) => entryKey(a) === entryKey(b);

/** Better or worse than an earlier check, on the tasks both checks tried (a task = mean of its tries). */
export function compare(cur, prev) {
  const byTask = (tries) => tries.reduce((m, t) => ((m[t.taskId] ||= []).push(t.score), m), {});
  const a = byTask(cur), b = byTask(prev);
  const common = Object.keys(a).filter((k) => b[k]);
  if (!common.length) return null;
  const mean = (m) => common.reduce((s, k) => s + m[k].reduce((x, y) => x + y, 0) / m[k].length, 0) / common.length;
  return { delta: Math.round(mean(a) - mean(b)), tasks: common.length };
}

/** Anonymous summary for download: ids, scores and timings only. No transcripts or names. */
export function exportRows(attempts) {
  return attempts.map((a) => ({
    task: a.taskId, engine: a.engine,
    verdict: a.verdict, corrected_verdict: a.corrected?.verdict || null, decision: a.decision,
    score: a.score ?? null, ...(a.checks || {}),
    record_ms: a.recordMs ?? null, stop_to_final_ms: a.stopToFinalMs ?? null, samajh_ms: a.samajhMs ?? null,
  }));
}

export const median = (xs) => {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
};
