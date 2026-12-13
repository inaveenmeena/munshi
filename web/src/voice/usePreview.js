import { useRef } from 'react';
import { api } from '../lib.js';
import { billLine } from '../saveSafety.js';

export function usePreview({ bump, talk, session, bill }) {
  const { ctx, listener, turnGen } = session;
  const { billing, linesOf } = bill;

  // The words heard so far are read by the rules (free, ~ms) and shown as lines on the bill
  // as they are spoken. Nothing is kept from this: the final words make the real lines.
  const preview = useRef({ seq: 0, timer: null, lines: [], text: '' });
  function clearPreview() { clearTimeout(preview.current.timer); preview.current.seq++; preview.current.held = false; if (preview.current.lines.length) { preview.current.lines = []; bump(); } preview.current.text = ''; }
  /** The last words are final and being read properly: keep what is on the bill until that reading lands. */
  function holdPreview() { clearTimeout(preview.current.timer); preview.current.seq++; preview.current.held = true; }
  function hearLive(txt, gen) {
    const words = String(txt || '').replace(/…/g, '').trim();
    if (!billing('voice') || preview.current.held) return;
    clearTimeout(preview.current.timer);
    const seq = ++preview.current.seq;
    if (words.length < 3 || words === preview.current.text) return;
    preview.current.timer = setTimeout(async () => {
      try {
        const r = await api('/api/understand/preview', { method: 'POST', body: { text: words, context: { bill: talk.current.bill?.lines.length ? true : undefined, lastCustomerId: ctx.current.lastCustomerId } } });
        if (seq !== preview.current.seq || gen !== turnGen.current || !listener.current) return;
        const next = r.kind === 'proposals' ? r.proposals.filter(billLine).flatMap(linesOf).map((l) => ({ ...l, hearing: true })) : [];
        // Partial recognition can briefly retract whole items. Only the final parse may remove them.
        if (!next.length || next.length < preview.current.lines.length) return;
        preview.current.text = words;
        preview.current.lines = next;
        bump();
      } catch { /* the preview is a nicety; the final words still count */ }
    }, 250);
  }

  return { preview, clearPreview, holdPreview, hearLive };
}
