import { STR } from '../i18n.js';
import { api, rid } from '../lib.js';
import { tick } from '../voice.js';
import { blockers, isStock, billLine, billConflict } from '../saveSafety.js';

export function createTurns({ muted, screen, go, bump, talk, feed, session, saves, bill, replies, livePreview }) {
  const { setMic, ctx, turnGen, counter, speak, pending, beginTurn, remember, addBot } = session;
  const { save } = saves;
  const { billing, addToBill, applyEdits, editBill } = bill;
  const { askFor, command, fill } = replies;
  const { preview, clearPreview } = livePreview;

  async function handleUtterance(text, source, label, english, alternatives) {
    beginTurn();
    if (!text || text.trim().length < 2) { clearPreview(); addBot(STR.notUnderstood, { error: true }); speak(STR.notUnderstood); setMic('idle'); return; }
    feed().push({ kind: 'user', id: rid(), text, source, label });
    bump();
    setMic('processing');
    const p = pending().find((c) => blockers(c.p).length) || pending()[0];
    const context = {
      stock: talk.current.stockMode || undefined,
      bill: talk.current.bill?.lines.length ? true : undefined,
      // the open bill's lines, so "Maggi hatao" or "cheeni 3 kilo kar do" can change one
      billLines: talk.current.bill?.lines.length ? talk.current.bill.lines.map((l) => ({ id: l.id, name: l.name, product_id: l.product?.id })) : undefined,
      lastCustomerId: ctx.current.lastCustomerId,
      pending: p ? { issues: (p.p.issues || []).filter((i) => i.blocking).map((i) => ({ field: i.field, code: i.code, options: i.options, blocking: true })).concat(blockers(p.p).map((f) => ({ field: f, blocking: true }))), customer: p.p.customer, type: p.p.type, amount: p.p.amount } : null,
      recent: ctx.current.turns.slice(-6),
    };
    ctx.current.turns.push({ role: 'shopkeeper', text });
    const gen = turnGen.current;
    let r;
    try {
      const useEnglish = english && !/[ऀ-ॿ]/.test(text) && !/[a-z]/i.test(text);
      r = await api('/api/understand', { method: 'POST', body: { text: useEnglish ? english : text, context, alternatives: useEnglish ? undefined : alternatives } });
      if (r.kind === 'unknown' && english && english !== text) r = await api('/api/understand', { method: 'POST', body: { text: english, context } });
    } catch (e) {
      if (gen !== turnGen.current) return;
      setMic('idle');
      clearPreview();
      const msg = e.network ? STR.offlineBanner : { hi: e.message, hinglish: e.message, en: e.message };
      addBot(msg, { error: true, retry: { text, source } });
      speak(msg);
      return;
    }
    if (gen !== turnGen.current) return; // closed while Munshi was reading it
    setMic('idle');
    // the real lines replace the ones shown while speaking, in the same render
    preview.current.lines = []; preview.current.held = false; preview.current.text = '';
    // A reply received after its slip was resolved must not land on the next slip.
    if (p && ['fill', 'command'].includes(r.kind) && p !== (pending().find(c => blockers(c.p).length) || pending()[0])) return;
    route(r, text, source);
    bump();
  }

  function route(r, text, source) {
    if (r.edits?.length) applyEdits(r.edits, text);
    if (r.kind === 'bill_mode') {
      editBill(b => { b.mode = r.mode; b.modeSaid = true; b.customer = null; });
      return;
    }
    if (r.kind === 'bill_edit') { if (!muted) tick(); bump(); return; }
    if (r.kind === 'command') return command(r.command);
    if (r.kind === 'fill') return fill(r.fill);
    if (r.kind === 'clarify') { addBot(r.text, { ask: true }); remember(r.text); speak(r.text); return; }
    if (r.kind === 'query') {
      const a = r.answer;
      if (a?.customer_id) ctx.current.lastCustomerId = a.customer_id;
      feed().push({ kind: 'answer', id: rid(), answer: a, engine: r.engine });
      remember(a.text);
      speak(a.text);
      return;
    }
    if (r.kind === 'proposals') {
      // On the listening screen a sale is noted on the open bill, not saved: the bill grows as
      // they speak, prices can be fixed with a tap, and "Lodge bill" writes it once.
      if (billing(source) && r.proposals.length && r.proposals.every(billLine)) {
        if (billConflict(talk.current.bill, r.proposals)) {
          const msg = {
            hi: 'अलग खाते या भुगतान हैं। एक बार में एक बिल बोलिए।',
            hinglish: 'Alag khate ya payment hain. Ek baar mein ek bill boliye.',
            en: 'Different accounts or payment modes. Please say one bill at a time.',
          };
          addBot(msg, { ask: true });
          speak(msg);
          return;
        }
        r.proposals.forEach((p) => addToBill(p, text));
        if (!muted) tick();
        bump();
        return;
      }
      const added = r.proposals.map((p) => {
        const c = { kind: 'card', id: rid(), p, state: 'pending', request_id: rid(), source, transcript: text, engine: r.engine };
        if (p.customer?.status === 'matched') ctx.current.lastCustomerId = p.customer.id;
        feed().push(c);
        return c;
      });
      remember(r.proposals.map((p) => `proposed ${p.type || '?'} ₹${p.amount ?? '?'} ${p.customer?.name || ''}`).join('; '));
      // Clear entries are written at once (no confirm step); unclear ones get one question.
      const unclear = added.filter((c) => blockers(c.p).length);
      added.filter((c) => !blockers(c.p).length).forEach((c) => save(c.id));
      // Stock lives on the Maal page: a stock change said anywhere is saved and shown there
      if (added.length && added.every((c) => isStock(c.p)) && !unclear.length && screen.name !== 'stock') {
        counter.current.hold = true;
        go('stock', { highlight: added[0].p.product?.id });
      }
      if (unclear.length) askFor(unclear[0].p);
      return;
    }
    addBot(STR.notUnderstood, { error: true });
    speak(STR.notUnderstood);
  }

  return { handleUtterance };
}
