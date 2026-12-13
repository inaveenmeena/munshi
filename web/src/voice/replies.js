import { reviewAdvance } from '../../../server/advance.js';
import { STR } from '../i18n.js';
import { rid } from '../lib.js';
import { blockers, billReady, applyReply, dropIssues, answerAmount } from '../saveSafety.js';

export function createReplies({ bump, talk, feed, shopData, session, saves, bill }) {
  const { data } = shopData;
  const { ctx, speak, pending, beginTurn, addBot } = session;
  const { save } = saves;
  const { lodgeBill } = bill;

  /** Munshi asks only when unsure: speak the one missing or ambiguous detail. */
  function askFor(p) {
    const blk = blockers(p);
    const iss = (p.issues || []).find((i) => i.blocking && blk.includes(i.field));
    speak(iss ? iss.message : { hi: 'कुछ जानकारी बाकी है।', hinglish: 'Kuch jaankari baaki hai.', en: 'Some details are missing.' });
  }
  /** Called after the shopkeeper answers Munshi's question on a slip: save as soon as nothing is missing. */
  function resolved(card) {
    reviewAdvance(card.p);
    if (card.state === 'pending' && !blockers(card.p).length) save(card.id);
    else if (card.state === 'pending') askFor(card.p);
  }

  function command(cmd) {
    const waiting = pending().find(c => blockers(c.p).length);
    if (cmd === 'confirm' && waiting) {
      const p = waiting.p;
      const check = p.issues.find(i => i.blocking);
      if (['collection_exceeds', 'amount_unusual', 'reply_review'].includes(check?.code)) {
        answerAmount(p, p.amount);
        bump();
        resolved(waiting);
      } else if (p.issues.some(i => i.blocking && ['customer_new', 'customer_fuzzy'].includes(i.code)) && blockers(p)[0] === 'customer') {
        dropIssues(p, 'customer');
        bump();
        resolved(waiting);
      } else askFor(p);
      return;
    }
    if (cmd === 'confirm' && talk.current.bill?.lines.length) { if (billReady(talk.current.bill)) lodgeBill(); else speak({ hi: 'पहले सबका दाम डालिए।', hinglish: 'Pehle sabka daam daaliye.', en: 'Add every price first.' }); return; }
    if (cmd === 'cancel' && waiting) {
      waiting.state = 'cancelled';
      const next = pending().find(c => blockers(c.p).length);
      if (next) askFor(next.p);
      else speak(STR.cancelled);
      bump();
      return;
    }
    if (cmd === 'cancel' && talk.current.bill?.lines.length) { talk.current.bill = null; addBot(STR.cancelledAll); speak(STR.cancelledAll); return; }
    if (cmd === 'confirm') {
      const ready = pending().filter((c) => !blockers(c.p).length);
      if (!ready.length) { addBot(STR.nothingPending); return; }
      ready.forEach((c) => save(c.id));
      return;
    }
    if (cmd === 'cancel') {
      const pc = pending();
      if (!pc.length) { addBot(STR.nothingPending); return; }
      pc.forEach((c) => { c.state = 'cancelled'; });
      addBot(STR.cancelledAll);
      speak(STR.cancelledAll);
      return;
    }
    if (cmd === 'undo_last') {
      const last = [...ctx.current.saved].reverse().find((x) => !x.reversed);
      if (!last) { addBot({ hi: 'इस बार कोई सेव की गई एंट्री नहीं है। "सारी एंट्री" में जाकर वापस लें।', hinglish: 'Is baar koi saved entry nahi hai. "Saari entries" mein jaakar wapas lein.', en: 'Nothing saved in this session. Use All entries to reverse older ones.' }); return; }
      queueReverse(last);
    }
  }

  function queueReverse(target) {
    beginTurn();
    const c = { kind: 'card', id: rid(), p: { type: 'reverse', target, amount: target.amount, issues: [] }, state: 'pending', request_id: rid(), source: 'manual' };
    feed().push(c);
    save(c.id); // no confirm: the original stays in the record and can be entered again
  }

  function fill(f) {
    const card = pending().find((c) => blockers(c.p).length) || pending()[0];
    if (!card) { addBot(STR.notUnderstood, { error: true }); return; }
    const p = card.p;
    applyReply(p, f, data.customers);
    if (f.customer?.id) ctx.current.lastCustomerId = f.customer.id;
    bump();
    resolved(card);
  }

  return { askFor, resolved, command, queueReverse, fill };
}
