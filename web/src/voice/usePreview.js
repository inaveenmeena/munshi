import { useRef } from 'react';
import { api } from '../lib.js';
import { billLine } from '../saveSafety.js';

export function usePreview({ bump, talk, session, bill }) {
  const { ctx, listener, turnGen } = session;
  const { billing, linesOf } = bill;

  // The words heard so far are read by the rules (free, ~ms) and shown as lines on the bill
  // as they are spoken. Nothing is kept from this: the final words make the real lines.
  const preview = useRef({ seq: 0, timer: null, lines: [], text: '' });
  function holdPreview() {
    const state = preview.current;
    clearTimeout(state.timer);
    state.timer = null;
    state.seq++;
    state.held = true;
  }
  function clearPreview() {
    holdPreview();
    const state = preview.current;
    state.held = false;
    state.text = '';
    if (state.lines.length) { state.lines = []; bump(); }
  }
  function hearLive(txt, gen) {
    const state = preview.current;
    if (!billing('voice') || state.held || gen !== turnGen.current) return;
    // Sample the latest partial even during continuous speech, without restarting the timer.
    state.pending = String(txt || '').replace(/…/g, '').trim();
    if (state.timer != null) return;
    state.timer = setTimeout(async () => {
      state.timer = null;
      const words = state.pending;
      const seq = ++state.seq;
      if (words.length < 3 || words === state.text || gen !== turnGen.current) return;
      try {
        const r = await api('/api/understand/preview', { method: 'POST', body: { text: words, context: { bill: talk.current.bill?.lines.length ? true : undefined, lastCustomerId: ctx.current.lastCustomerId } } });
        if (seq !== state.seq || gen !== turnGen.current || !listener.current) return;
        const next = r.kind === 'proposals' ? r.proposals.filter(billLine).flatMap(linesOf).map((l) => ({ ...l, hearing: true })) : [];
        // Partial recognition can briefly retract whole items. Only the final parse may remove them.
        if (!next.length || next.length < state.lines.length) return;
        state.text = words;
        state.lines = next;
        bump();
      } catch { /* the preview is a nicety; the final words still count */ }
    }, 250);
  }

  return { preview, clearPreview, holdPreview, hearLive };
}
