// /voice-lab: a test bench for the speech pipeline. Each named check is a run of tries with one
// pipeline (engine + whatever you changed); every try is scored on Heard, Understood, Safe and Speed.
// Read-only: it calls the rules-only preview endpoint and nothing else. No App, no shop data
// hooks, no offline queue, no saves, no audio kept. Check history keeps scores only, no words.
import { useEffect, useRef, useState } from 'react';
import { pickEngine, listen } from '../voice.js';
import { DEFAULT_FILTERS, loadRnnoise } from '../voice/filters.js';
import { cx } from '../ui.jsx';
import { TASKS, sameEntry, decide, score, heardScore, speedScore, tryScore, diagnose, summarize, compare, exportRows } from './cases.js';

const STORE = 'munshi.voiceLab.checks';
const now = () => Math.round(performance.now());
const loadChecks = () => { try { return JSON.parse(localStorage.getItem(STORE)) || []; } catch { return []; } };
const DECISION = {
  clear: ['Clear entry', 'bg-cash-tint text-cash-ink'],
  ask: ['Asks first', 'bg-warn-tint text-warn-ink'],
  none: ['No entry', 'bg-chip text-sub'],
  repeat: ['Repeat', 'bg-chip text-sub'],
};
const VERDICT = {
  match: ['Matches task', 'text-cash-ink'],
  held: ['Right, but asked', 'text-warn-ink'],
  wrong: ['Wrong, but held', 'text-warn-ink'],
  unsafe: ['Unsafe: wrong entry, no question', 'text-err'],
};
const TYPE = { credit_sale: 'Udhaar', collection: 'Wapas', cash_sale: 'Bikri', expense: 'Kharcha', stock_purchase: 'Maal kharida', stock_set: 'Stock', stock_add: 'Stock +', reverse: 'Undo' };
const ENGINE = { browser: 'Browser', sarvam: 'Sarvam', typed: 'Typed' };
const CHECKS = [['heard', 'Heard'], ['understood', 'Samajh'], ['speed', 'Speed']];
const tone = (n) => (n == null ? 'text-faint' : n >= 85 ? 'text-cash-ink' : n >= 60 ? 'text-warn-ink' : 'text-err');

async function samajh(text, alternatives) {
  const t0 = now();
  // Fresh context every time: a try never inherits the previous customer.
  const r = await fetch('/api/understand/preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, alternatives, context: {} }) });
  if (!r.ok) throw new Error(`Samajh error ${r.status}`);
  const result = await r.json();
  return { result, ms: now() - t0 };
}

function Chip({ children, className }) {
  return <span className={cx('inline-flex items-center rounded-full px-2.5 py-1 text-[length:var(--text-micro)] font-semibold', className)}>{children}</span>;
}

function Segmented({ value, options, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-full bg-well p-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={cx('min-h-[36px] flex-1 rounded-full border-0 px-2 text-[length:var(--text-meta)] font-semibold', value === v ? 'bg-white text-ink shadow-[var(--shadow-card)]' : 'bg-transparent text-sub')}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Big score plus the named checks, used for one try and for a whole check. */
function ScoreRow({ value, checks, unsafe, label }) {
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-[72px]">
        <p className={cx('m-0 text-[length:var(--text-head)] font-extrabold tabular-nums leading-none', tone(value))}>{value ?? '—'}</p>
        <p className="mt-1 mb-0 text-[length:var(--text-micro)] text-faint">{label}</p>
      </div>
      <dl className="m-0 grid flex-1 grid-cols-4 gap-1 text-center">
        {CHECKS.map(([k, t]) => (
          <div key={k}><dt className="text-[length:var(--text-micro)] text-faint">{t}</dt><dd className={cx('m-0 font-bold tabular-nums', tone(checks[k]))}>{checks[k] ?? '—'}</dd></div>
        ))}
        <div><dt className="text-[length:var(--text-micro)] text-faint">Safe</dt><dd className={cx('m-0 font-bold tabular-nums', unsafe ? 'text-err' : 'text-cash-ink')}>{unsafe ? `${unsafe} ✕` : '✓'}</dd></div>
      </dl>
    </div>
  );
}

function Understood({ run, title }) {
  if (!run) return null;
  const [dLabel, dClass] = DECISION[run.decision.decision];
  const [vLabel, vClass] = VERDICT[run.verdict];
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p className="m-0 text-[length:var(--text-micro)] font-semibold text-faint">{title}</p>
        <Chip className={dClass}>{dLabel}</Chip>
      </div>
      <p className="mt-2 mb-0 text-[length:var(--text-row)] text-ink break-words">“{run.text}”</p>
      {run.decision.lines.map((l, i) => (
        <p key={i} className="mt-2 mb-0 text-[length:var(--text-body)] font-semibold text-ink">
          {[TYPE[l.type] || l.type || 'Type ?', l.customer, l.product && [l.quantity, l.unit, l.product].filter((x) => x != null).join(' '),
            l.amount != null ? `₹${l.amount.toLocaleString('en-IN')}` : '₹ ?', l.type !== 'credit_sale' && l.mode].filter(Boolean).join(' · ')}
        </p>
      ))}
      {run.decision.reasons.length > 0 && <p className="mt-1 mb-0 text-[length:var(--text-meta)] text-sub">{run.decision.reasons.join(' · ')}</p>}
      <p className={cx('mt-2 mb-0 text-[length:var(--text-meta)] font-semibold', vClass)}>{vLabel}{run.notes.length ? ` · ${run.notes.join(', ')}` : ''}</p>
    </div>
  );
}

const card = 'rounded-2xl bg-white p-4 shadow-[var(--shadow-card)]';
const small = 'min-h-[40px] rounded-xl border-0 bg-chip px-3 text-[length:var(--text-meta)] font-semibold text-ink';
// A pipeline = engine + capture options. Changing any of them starts a new check.
const pipeOf = (engine, o) => {
  if (engine === 'typed') return 'typed';
  const g = o.grace && `grace ${o.grace / 1000}s`;
  const on = engine === 'browser' ? [g, o.top3 && 'top-3']
    : [g, o.codemix && 'codemix', o.balanced && 'balanced', o.browserNs ? 'chrome filter' : 'raw mic', o.highpass && 'rumble cut', o.rnnoise && 'RNNoise'];
  return [engine, ...on.filter(Boolean)].join(' · ');
};
const OPTIONS = {
  browser: [['grace', 'Stop grace'], ['top3', 'Top-3 guesses']],
  sarvam: [['grace', 'Stop grace'], ['codemix', 'Codemix'], ['balanced', 'Balanced stream'], ['browserNs', 'Chrome filter'], ['highpass', 'Cut rumble'], ['rnnoise', 'RNNoise']],
};
const GRACE_NEXT = { 500: 300, 300: 0, 0: 500 }; // the grace button steps through these
const optLabel = (k, t, o) => (k === 'grace' ? `${t} ${o.grace ? `${o.grace / 1000} s` : 'off'}` : t);

// Spoken tries Samajh got wrong, kept (text only, scripted sentences) to replay with npm run synth:misses.
const MISSES = 'munshi.voiceLab.misses';
const readMisses = () => { try { return JSON.parse(localStorage.getItem(MISSES)) || []; } catch { return []; } };
const keepMiss = (m) => localStorage.setItem(MISSES, JSON.stringify([...readMisses(), m].slice(-300)));

const pipeName = (pipe) => pipe.replace(/^\w+/, (e) => ENGINE[e] || e);
const newCheck = (pipe, engine, n) => ({ id: Date.now().toString(36), name: `${pipeName(pipe)} · ${n}`, pipe, engine, at: new Date().toISOString(), tries: [] });
const DOT = { match: 'bg-cash text-white', held: 'bg-warn text-ink', wrong: 'bg-warn text-ink', unsafe: 'bg-err text-white' };
/** The next task this check has not tried, after n; null when all are done. */
const nextOpen = (n, done) => {
  for (let k = 1; k <= TASKS.length; k++) { const i = (n + k) % TASKS.length; if (!done.has(TASKS[i].id)) return i; }
  return null;
};

export function VoiceLab() {
  const [config, setConfig] = useState(null);
  const [engine, setEngine] = useState('typed');
  const [opts, setOpts] = useState({ grace: 500, top3: true, codemix: true, balanced: true, ...DEFAULT_FILTERS }); // the app's defaults
  const [setup, setSetup] = useState(false);
  const [taskN, setTaskN] = useState(0);
  const [consent, setConsent] = useState(false);
  const [saveMisses, setSaveMisses] = useState(false);
  const [state, setState] = useState('idle'); // idle | listening | finishing | checking
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const [typed, setTyped] = useState('');
  const [attempt, setAttempt] = useState(null); // the latest try, with its words (memory only)
  const [fixing, setFixing] = useState(false);
  const [fix, setFix] = useState('');
  const [checks, setChecks] = useState(loadChecks); // newest first; [0] is the current check
  const ctrl = useRef(null);
  const heardNow = useRef(''); // latest live words, read at Stop for the early result
  const early = useRef(null); // promise of the early result for this try
  const [earlyView, setEarlyView] = useState(null);
  const gen = useRef(0); // late results from an old or cancelled try are ignored
  const times = useRef({});

  useEffect(() => {
    fetch('/api/config').then((r) => r.json()).then((c) => {
      setConfig(c);
      const e = pickEngine(c);
      setEngine(e === 'none' ? 'typed' : 'browser'); // Sarvam is paid: never the default
    }).catch(() => setConfig({ voice_lab: false }));
    const release = () => { gen.current++; ctrl.current?.abort(); };
    window.addEventListener('pagehide', release);
    return () => { window.removeEventListener('pagehide', release); release(); };
  }, []);
  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify(checks)); } catch { /* private mode: history stays in memory */ } }, [checks]);

  const task = TASKS[taskN];
  const pipe = pipeOf(engine, opts);
  const current = (checks[0]?.pipe ?? checks[0]?.engine) === pipe ? checks[0] : null;
  const done = new Set(current?.tries.map((t) => t.taskId) || []);

  /** Add a try to the current check, starting one when the pipeline changed. */
  function record(t) {
    setChecks((cs) => {
      const head = (cs[0]?.pipe ?? cs[0]?.engine) === t.pipe ? cs[0] : newCheck(t.pipe, t.engine, cs.length + 1);
      const rest = head === cs[0] ? cs.slice(1) : cs;
      return [{ ...head, tries: [...head.tries, t] }, ...rest];
    });
  }
  function startCheck() {
    cancel(); setAttempt(null); setTaskN(0);
    setChecks((cs) => [newCheck(pipe, engine, cs.length + 1), ...cs]);
  }
  function rename(name) { setChecks((cs) => (current ? [{ ...cs[0], name }, ...cs.slice(1)] : cs)); }
  function change(fn) { cancel(); setAttempt(null); fn(); }

  async function analyse(text, extra) {
    const id = gen.current;
    const tk = task, n = taskN; // the task is frozen when the try starts
    setState('checking');
    try {
      const { result, ms } = await samajh(text, extra.alternatives);
      if (id !== gen.current) return;
      const decision = decide(result);
      const run = { text, decision, ...score(tk.expect, decision) };
      const heard = extra.engine === 'typed' ? null : heardScore(text, tk.say);
      const s = tryScore({ verdict: run.verdict, heard, speed: speedScore(extra.stopToFinalMs) });
      const e = early.current ? await early.current : null;
      early.current = null;
      if (id !== gen.current) return;
      const t = { taskId: tk.id, engine, pipe, recordMs: extra.recordMs ?? null, stopToFinalMs: extra.stopToFinalMs ?? null, samajhMs: ms, verdict: run.verdict, decision: decision.decision,
        earlyMs: e?.ms ?? null, earlySame: e ? sameEntry(e.decision, decision) : null, ...s };
      record(t);
      if (saveMisses && run.verdict !== 'match' && extra.engine !== 'typed') keepMiss({ task: tk.id, text, alternatives: extra.alternatives || [], engine, pipe, verdict: run.verdict, at: new Date().toISOString() });
      setAttempt({ ...t, n, actualEngine: extra.engine, choice: result.heard_choice, run, why: diagnose({ verdict: run.verdict, heard }) });
      setFix(text); setFixing(false); setTyped('');
      const nx = nextOpen(n, new Set([...done, tk.id]));
      if (nx != null) setTaskN(nx); // straight on to the next task; the result stays below
    } catch (e) {
      if (id === gen.current) setError(e.message || 'Samajh did not answer');
    } finally {
      if (id === gen.current) setState('idle');
    }
  }

  function start() {
    setError(''); setInterim(''); setEarlyView(null); heardNow.current = ''; early.current = null;
    const id = ++gen.current;
    times.current = { start: now() };
    setState('listening');
    ctrl.current = listen(engine, 'hi-IN', {
      onInterim: (t) => { if (id === gen.current) { setInterim(t); if (t && t !== '…') heardNow.current = t; } },
      onFinal: (r) => {
        if (id !== gen.current) return;
        const t = times.current;
        const fin = now();
        analyse(r.text, { engine: r.engine || engine, alternatives: r.alternatives, recordMs: (t.stop ?? fin) - t.start, stopToFinalMs: t.stop ? fin - t.stop : null });
      },
      onError: (msg) => { if (id === gen.current) setError(msg); },
      onEnd: () => { if (id === gen.current) { ctrl.current = null; setState((s) => (s === 'checking' ? s : 'idle')); } },
    }, { manual: true, tailMs: opts.grace, alternatives: opts.top3 ? 3 : 1, sarvam: { mode: opts.codemix ? 'codemix' : undefined, stream: opts.balanced ? 'balanced' : undefined }, filters: { browserNs: opts.browserNs, highpass: opts.highpass, rnnoise: opts.rnnoise } });
  }
  function stop() {
    times.current.stop = now(); setState('finishing'); ctrl.current?.stop();
    // Early result: read the live words already on screen, while the final text is still coming.
    const said = heardNow.current.trim(), id = gen.current, t0 = now();
    early.current = said ? samajh(said).then(({ result }) => {
      const e = { ms: now() - t0, decision: decide(result) };
      if (id === gen.current) setEarlyView(e);
      return e;
    }).catch(() => null) : null;
  }
  function cancel() { gen.current++; ctrl.current?.abort(); ctrl.current = null; early.current = null; setEarlyView(null); setInterim(''); setState('idle'); }

  // Re-running a corrected transcript isolates Samajh from hearing. It is shown, not scored.
  async function rerun() {
    const text = fix.trim();
    if (!text || !attempt) return;
    setState('checking');
    try {
      const { result } = await samajh(text);
      const decision = decide(result);
      setAttempt((a) => ({ ...a, corrected: { text, decision, ...score(TASKS[a.n].expect, decision) } }));
    } catch (e) { setError(e.message); } finally { setState('idle'); }
  }
  function downloadMisses() {
    const rows = readMisses();
    if (!rows.length) { setError('No saved misses. Enable missed phrase storage before testing.'); return; }
    const blob = new Blob([rows.map((r) => JSON.stringify(r)).join('\n') + '\n'], { type: 'application/x-ndjson' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'misses.jsonl' });
    a.click(); URL.revokeObjectURL(a.href);
  }
  function download() {
    const out = checks.map((c) => ({ name: c.name, engine: c.engine, at: c.at, summary: summarize(c.tries), tries: exportRows(c.tries) }));
    const blob = new Blob([JSON.stringify({ when: new Date().toISOString(), checks: out }, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'voice-lab-checks.json' });
    a.click(); URL.revokeObjectURL(a.href);
  }

  if (!config) return <div className="min-h-dvh bg-paper" />;
  if (!config.voice_lab) {
    return (
      <main className="mx-auto min-h-dvh max-w-[480px] bg-paper p-6 text-ink">
        <h1 className="text-[length:var(--text-title)] font-extrabold">Voice Lab is off</h1>
        <p className="text-sub">Start a local test server with MUNSHI_VOICE_LAB=1 to use it.</p>
        <a href="/" className="font-semibold text-forest">Open Munshi</a>
      </main>
    );
  }

  const busy = state !== 'idle';
  const live = state === 'listening' || state === 'finishing';
  const engines = [['browser', 'Browser'], ...(config.speech?.sarvam ? [['sarvam', 'Sarvam (paid)']] : []), ['typed', 'Typed']];
  const sum = current ? summarize(current.tries) : null;
  const complete = done.size === TASKS.length;
  const lastBy = {}; for (const t of current?.tries || []) lastBy[t.taskId] = t; // latest try per task
  const past = checks.filter((c) => c.tries.length);
  const prev = past.find((c) => c !== current);
  const vs = current?.tries.length && prev ? compare(current.tries, prev.tries) : null;
  const best = past.reduce((b, c) => { const s = summarize(c.tries); return !s.unsafe && s.tasks >= 5 && (!b || s.score > b.s) ? { id: c.id, s: s.score } : b; }, null);
  const needConsent = engine !== 'typed' && !consent;

  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col bg-paper text-ink">
      <header className="flex items-center justify-between gap-3 px-4 pt-4">
        <h1 className="m-0 text-[length:var(--text-title)] font-extrabold">Voice Lab</h1>
        <Chip className="bg-lime-soft text-lime-ink">No ledger writes</Chip>
      </header>

      <div className="flex flex-1 flex-col gap-3 px-4 pt-3 pb-36">
        {/* Pipeline: one line until opened */}
        <section className={card} aria-label="Pipeline">
          <button type="button" onClick={() => setSetup((v) => !v)} aria-expanded={setup}
            className="flex w-full items-center gap-3 border-0 bg-transparent p-0 text-left">
            <span className="min-w-0 flex-1">
              <span className="block text-[length:var(--text-micro)] font-semibold text-faint">Testing</span>
              <span className="block truncate font-bold">{pipeName(pipe)}</span>
            </span>
            <span className="text-[length:var(--text-meta)] font-semibold text-forest">{setup ? 'Done' : 'Change'}</span>
          </button>
          {setup && (
            <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
              <Segmented label="Engine" value={engine} onChange={(v) => change(() => setEngine(v))} options={engines} />
              {engine !== 'typed' && (
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Capture options">
                  {OPTIONS[engine].map(([k, t]) => (
                    <button key={k} type="button" aria-pressed={!!opts[k]}
                      onClick={() => change(() => { setOpts((o) => ({ ...o, [k]: k === 'grace' ? GRACE_NEXT[o.grace] : !o[k] })); if (k === 'rnnoise' && !opts.rnnoise) loadRnnoise().catch((e) => setError('RNNoise did not load: ' + e.message)); })}
                      className={cx('min-h-[40px] rounded-xl border-0 px-3 text-[length:var(--text-meta)] font-semibold', opts[k] ? 'bg-forest text-lime' : 'bg-well text-sub')}>
                      {opts[k] ? '✓ ' : ''}{optLabel(k, t, opts)}
                    </button>
                  ))}
                </div>
              )}
              {engine !== 'typed' && <label className="flex items-center gap-2 text-meta">
                <input type="checkbox" checked={saveMisses} onChange={e => setSaveMisses(e.target.checked)} />
                Keep missed phrases and alternatives on this device (up to 300)
              </label>}
              <p className="m-0 text-[length:var(--text-micro)] text-faint">Changes start a new check. Scores stay on this device.</p>
            </div>
          )}
        </section>

        {/* Current check: score, progress dots (tap to jump), better/worse */}
        <section className={card} aria-label="Current check">
          <div className="mb-3 flex items-center gap-2">
            <input value={current?.name ?? `${pipeName(pipe)} · ${checks.length + 1}`} onChange={(e) => rename(e.target.value)} disabled={!current}
              aria-label="Check name" className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-off bg-white px-3 font-semibold disabled:border-transparent disabled:bg-chip disabled:text-sub" />
            <button type="button" onClick={startCheck} className={small}>New check</button>
          </div>
          {sum ? <ScoreRow value={sum.score} checks={sum} unsafe={sum.unsafe} label={complete ? 'Check complete' : `${sum.tasks}/${TASKS.length} tasks`} />
            : <p className="m-0 text-[length:var(--text-meta)] text-sub">Say each task. The score updates after every try.</p>}
          {vs && <p className={cx('mt-2 mb-0 text-[length:var(--text-meta)] font-semibold', vs.delta > 0 ? 'text-cash-ink' : vs.delta < 0 ? 'text-err' : 'text-sub')}>
            {vs.delta > 0 ? `Better by ${vs.delta}` : vs.delta < 0 ? `Worse by ${-vs.delta}` : 'Same'} than “{prev.name}” ({vs.tasks} shared)</p>}
          <div className="mt-3 grid grid-cols-10 gap-1" role="group" aria-label="Tasks">
            {TASKS.map((t, i) => (
              <button key={t.id} type="button" onClick={() => change(() => setTaskN(i))} aria-label={`Task ${t.id}${lastBy[t.id] ? `, ${VERDICT[lastBy[t.id].verdict][0]}` : ''}`} aria-current={i === taskN}
                className={cx('aspect-square min-h-[30px] rounded-lg border-0 text-[length:var(--text-micro)] font-bold tabular-nums',
                  lastBy[t.id] ? DOT[lastBy[t.id].verdict] : 'bg-well text-sub', i === taskN && 'ring-2 ring-forest ring-offset-2 ring-offset-white')}>
                {i + 1}
              </button>
            ))}
          </div>
        </section>

        {/* The task to say now */}
        <section className="rounded-2xl bg-forest p-4 text-white" aria-label="Task" aria-live="polite">
          <div className="flex items-center justify-between">
            <p className="m-0 text-[length:var(--text-micro)] font-semibold text-lime">Task {taskN + 1} of {TASKS.length}{done.has(task.id) ? ' · tried, again?' : ''}</p>
            <button type="button" onClick={() => change(() => setTaskN((nextOpen(taskN, done)) ?? (taskN + 1) % TASKS.length))} className="min-h-[32px] border-0 bg-transparent text-[length:var(--text-meta)] font-semibold text-lime">Skip</button>
          </div>
          <p className="mt-1 mb-0 text-[length:var(--text-title)] font-bold leading-snug">{task.say}</p>
          <p className="mt-1 mb-0 text-[length:var(--text-meta)] text-white/70">Expected: {task.goal}</p>
          {live && (
            <p className="mt-3 mb-0 rounded-xl bg-white/10 p-3 text-[length:var(--text-row)] italic text-white">
              {state === 'finishing' ? 'Finishing… ' : ''}{interim || 'Listening…'}
            </p>
          )}
          {earlyView && (state === 'finishing' || state === 'checking') && earlyView.decision.lines[0] && (
            <p className="mt-3 mb-0 text-[length:var(--text-meta)] text-lime">Early ({earlyView.ms} ms): {[TYPE[earlyView.decision.lines[0].type], earlyView.decision.lines[0].customer, earlyView.decision.lines[0].amount != null && `₹${earlyView.decision.lines[0].amount}`].filter(Boolean).join(' · ')}</p>
          )}
          {state === 'checking' && <p className="mt-3 mb-0 text-[length:var(--text-meta)] text-lime">Samajh is reading…</p>}
        </section>

        {error && <p role="alert" className="m-0 rounded-xl bg-err-tint p-3 text-[length:var(--text-meta)] text-err">{error}</p>}

        {/* Last result */}
        {attempt && (
          <section className={cx(card, 'flex flex-col gap-3')} aria-label="Last try">
            <div className="flex items-center justify-between">
              <p className="m-0 text-[length:var(--text-micro)] font-semibold text-faint">Last try · Task {attempt.n + 1}</p>
              <button type="button" onClick={() => change(() => setTaskN(attempt.n))} className="min-h-[32px] border-0 bg-transparent text-[length:var(--text-meta)] font-semibold text-forest">Try again</button>
            </div>
            <ScoreRow value={attempt.score} checks={attempt.checks} unsafe={attempt.verdict === 'unsafe' ? 1 : 0} label="This try" />
            <Understood run={attempt.run} title={`Heard · ${ENGINE[attempt.actualEngine] || attempt.actualEngine}`} />
            {attempt.choice?.guesses.length > 1 && (
              <p className="m-0 text-[length:var(--text-micro)] text-sub">
                {attempt.choice.picked ? `Used guess ${attempt.choice.picked + 1} of ${attempt.choice.guesses.length}` : `Kept first of ${attempt.choice.guesses.length} guesses`}: {attempt.choice.guesses.map((g, i) => `${i + 1}. “${g}”`).join('  ')}
              </p>
            )}
            {attempt.why && <p className="m-0 text-[length:var(--text-meta)] font-semibold">{attempt.why}</p>}
            <p className="m-0 text-[length:var(--text-micro)] text-faint">
              {attempt.recordMs != null && `Spoke ${(attempt.recordMs / 1000).toFixed(1)} s · `}
              {attempt.stopToFinalMs != null && `Stop to text ${attempt.stopToFinalMs} ms · `}Samajh {attempt.samajhMs} ms
              {attempt.earlyMs != null && ` · Early result ${attempt.earlyMs} ms, ${attempt.earlySame ? 'same as final ✓' : 'differed ✗'}`}
            </p>
            {!fixing ? (
              <button type="button" onClick={() => setFixing(true)} className={cx(small, 'self-start')}>Fix transcript & re-run</button>
            ) : (
              <div className="flex flex-col gap-2 border-t border-line pt-3">
                <label htmlFor="fix" className="text-[length:var(--text-micro)] font-semibold text-faint">What was actually said (not scored)</label>
                <textarea id="fix" rows={2} value={fix} onChange={(e) => setFix(e.target.value)} className="rounded-xl border border-off p-3 text-[length:var(--text-row)]" />
                <button type="button" onClick={rerun} disabled={busy || !fix.trim()} className="min-h-[44px] rounded-xl border-0 bg-forest font-semibold text-white disabled:bg-off">Re-run Samajh</button>
              </div>
            )}
            {attempt.corrected && <Understood run={attempt.corrected} title="Corrected transcript" />}
          </section>
        )}

        {/* History: this check's tries, then every check */}
        {current?.tries.length > 0 && (
          <section className={card} aria-label="This check's tries">
            <p className="m-0 mb-1 font-bold">This check</p>
            <ul className="m-0 list-none p-0">
              {[...current.tries].reverse().map((t, i) => {
                const tk = TASKS.find((x) => x.id === t.taskId);
                return (
                  <li key={i} className="flex items-center gap-3 border-b border-line py-2 last:border-0">
                    <span className={cx('grid size-7 shrink-0 place-items-center rounded-lg text-[length:var(--text-micro)] font-bold', DOT[t.verdict])}>{TASKS.indexOf(tk) + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[length:var(--text-meta)]">{tk?.goal}</span>
                      <span className={cx('block text-[length:var(--text-micro)] font-semibold', VERDICT[t.verdict][1])}>{VERDICT[t.verdict][0]}</span>
                    </span>
                    <span className={cx('font-extrabold tabular-nums', tone(t.score))}>{t.score}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {past.length > 0 && (
          <section className={card} aria-label="All checks">
            <p className="m-0 mb-1 font-bold">All checks</p>
            <ul className="m-0 list-none p-0">
              {past.map((c) => {
                const s = summarize(c.tries);
                return (
                  <li key={c.id} className="flex items-center gap-3 border-b border-line py-2 last:border-0">
                    <div className="min-w-0 flex-1">
                      <p className="m-0 truncate text-[length:var(--text-meta)] font-semibold">{c.name}{c === current ? ' · now' : ''}{best?.id === c.id && <Chip className="ml-2 bg-lime-soft text-lime-ink">Best</Chip>}</p>
                      <p className="m-0 text-[length:var(--text-micro)] text-sub">
                        {s.tasks}/{TASKS.length} · Heard {s.heard ?? '—'} · Samajh {s.understood ?? '—'} · Speed {s.speed ?? '—'}
                        {s.earlySame != null && ` · Early ${s.earlySame}% same`}
                        {s.unsafe ? <span className="text-err"> · {s.unsafe} unsafe</span> : null}
                      </p>
                    </div>
                    <span className={cx('text-[length:var(--text-amount)] font-extrabold tabular-nums', tone(s.score))}>{s.score ?? '—'}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 mb-0 text-[length:var(--text-micro)] text-faint">Best needs 5+ tasks and no unsafe try. Scores come from your tries only.</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={download} className={cx(small, 'flex-1')}>Download</button>
              <button type="button" onClick={downloadMisses} className={cx(small, 'flex-1')}>Misses</button>
              <button type="button" onClick={() => { if (confirm('Delete all check scores and saved misses on this phone?')) { setChecks([]); setAttempt(null); setSaveMisses(false); localStorage.removeItem(MISSES); } }} className={cx(small, 'flex-1')}>Clear history</button>
            </div>
          </section>
        )}
      </div>

      {/* One thumb control */}
      <nav className="fixed inset-x-0 bottom-0 mx-auto flex max-w-[480px] flex-col gap-2 bg-paper/95 px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] backdrop-blur">
        {needConsent && (
          <label className="flex items-start gap-3 rounded-xl bg-warn-tint p-3 text-[length:var(--text-micro)] text-warn-ink">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>{engine === 'browser' ? 'Browser speech may send audio to the browser maker’s servers.' : 'Sarvam is a paid call per try.'} No audio kept. Scores stay on this device. Only record people who agreed.</span>
          </label>
        )}
        {engine === 'typed' ? (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim() && !busy) { gen.current++; setError(''); analyse(typed.trim(), { engine: 'typed' }); } }}>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type what was said" aria-label="Typed phrase"
              className="min-h-[56px] min-w-0 flex-1 rounded-2xl border border-off bg-white px-4 text-[length:var(--text-row)]" />
            <button type="submit" disabled={busy || !typed.trim()} className="min-h-[56px] rounded-2xl border-0 bg-forest px-5 font-bold text-lime disabled:bg-off disabled:text-faint">Check</button>
          </form>
        ) : live ? (
          <div className="flex gap-2">
            <button type="button" onClick={stop} disabled={state === 'finishing'} className="min-h-[64px] flex-1 rounded-2xl border-0 bg-forest text-[length:var(--text-amount)] font-bold text-lime disabled:opacity-60">
              {state === 'finishing' ? 'Finishing…' : '■  Stop'}
            </button>
            <button type="button" onClick={cancel} aria-label="Cancel this try" className="min-h-[64px] w-[88px] rounded-2xl border-0 bg-chip font-semibold text-ink">Cancel</button>
          </div>
        ) : (
          <button type="button" onClick={start} disabled={busy || needConsent} className="min-h-[64px] w-full rounded-2xl border-0 bg-forest text-[length:var(--text-amount)] font-bold text-lime disabled:bg-off disabled:text-faint">
            {state === 'checking' ? 'Reading…' : needConsent ? 'Tick the note to start' : `●  Tap to speak · Task ${taskN + 1}`}
          </button>
        )}
      </nav>
    </main>
  );
}
