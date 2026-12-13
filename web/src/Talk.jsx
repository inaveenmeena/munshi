import { useState } from 'react';
import { Listening } from './talk/Listening.jsx';
import { Review } from './talk/Review.jsx';
import { Done } from './talk/Done.jsx';

export function Talk({ app }) {
  const { t, L, talk, closeTalk } = app;
  const [typing, setTyping] = useState(false);
  const feed = talk.feed;
  const cards = feed.filter((f) => f.kind === 'card');
  const listening = app.mic === 'listening';
  const busy = app.mic === 'processing' || cards.some((c) => c.state === 'saving');
  const unresolved = cards.some((c) => ['pending', 'failed', 'saving'].includes(c.state));
  const saved = cards.filter((c) => c.state === 'saved' || c.state === 'queued');
  const talkItems = feed.filter((f) => f.kind === 'answer' || f.kind === 'bot');
  const close = () => closeTalk(); // closeTalk also drops anything still being heard

  // Done: everything said was written, nothing to ask, nothing to read out.
  // a notice (mic blocked, nothing heard) does not take the open bill off the screen; it shows above the panel
  const billOpen = app.bill?.lines.length > 0 || app.hearing.length > 0;
  // an open bill keeps the voice screen: recording it, then checking it, until it is saved. A
  // question or answer Munshi gives meanwhile shows above the bill instead of taking it away.
  const reply = billOpen && ['bot', 'answer'].includes(feed[feed.length - 1]?.kind) ? feed[feed.length - 1] : null;
  const said = (f) => { const x = f.kind === 'answer' ? f.answer?.text : f.text; return typeof x === 'string' ? x : L(x || {}); };
  if (billOpen && !unresolved) return <Listening app={app} typing={typing || !!(reply?.error && !reply.retry)} setTyping={setTyping} onClose={close} busy={busy} note={reply ? said(reply) : null} noteAsk={!!reply && !reply.error} />;
  if (!listening && !busy && !unresolved && saved.length && !talkItems.length) return <Done app={app} saved={saved} onClose={close} />;
  // Mic blocked or no speech engine: stay on the listening screen, open for typing, with the reason.
  const onlyErrors = feed.length > 0 && feed.every((f) => f.kind === 'bot' && f.error && !f.retry);
  // Dark listening screen while hearing / thinking, and before anything was said.
  if (listening || busy || onlyErrors || !feed.some((f) => f.kind !== 'user')) return <Listening app={app} typing={typing || onlyErrors} setTyping={setTyping} onClose={close} busy={busy} note={onlyErrors ? L(feed[feed.length - 1].text) : null} />;
  return <Review app={app} onClose={close} />;
}
export { launchFromMic } from './talk/orb.jsx';
export { PayButton } from './talk/Payment.jsx';
