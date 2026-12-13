import { STR, tr } from '../i18n.js';
import { api, enqueue, queued, rid, buzz, deviceName, billNo, editPayload } from '../lib.js';
import { blockers, isStock } from '../saveSafety.js';
import { savedLine } from './receipts.js';

export function createSaves({ lang, go, setSheet, bump, talk, t, showToast, toastAdd, findCard, shopData, session, actions }) {
  const { setOnline, setPendingSync, refresh } = shopData;
  const { ctx, closeTimer, speak, unresolved, closeTalk } = session;
  const { skipLine, undoSave } = actions;

  async function save(id) {
    const c = findCard(id);
    if (!c || c.state === 'saving' || c.state === 'saved' || c.state === 'queued' || blockers(c.p).length) return;
    c.state = 'saving'; c.error = null; bump();
    const p = c.p;
    let path; let body;
    if (p.type === 'reverse') {
      path = `/api/transactions/${p.target.id}/reverse`; body = { request_id: c.request_id, reason: 'Voice undo' };
    } else if (p.type === 'stock_set' || p.type === 'stock_add') {
      path = '/api/stock'; body = { request_id: c.request_id, product_id: p.product.id, kind: p.type === 'stock_set' ? 'set' : 'add', quantity: p.quantity };
    } else {
      path = '/api/transactions';
      body = {
        request_id: c.request_id, confirmedAdvance: p.confirmedAdvance, type: p.type, amount: p.amount, business_date: p.business_date, category: p.category, payment_mode: p.payment_mode,
        product_id: p.product?.id, quantity: p.quantity, unit: p.unit, rate: p.rate ?? undefined, transcript: c.transcript, source: c.source, note: p.note,
        items: p.items?.length ? p.items.map((i) => ({ product_id: i.product?.id || null, name: i.name, quantity: i.quantity, unit: i.unit, rate: i.rate, amount: i.amount })) : undefined,
        due_date: p.due_date, supplier: p.supplier, device: deviceName(), language: lang,
        // "check" marks entries Munshi had to work out or guess at, so they can be looked at again
        confidence: (p.issues || []).some((i) => !['customer_new', 'split_partial'].includes(i.code)) ? 'check' : 'sure',
      };
      if (p.customer?.status === 'matched') body.customer_id = p.customer.id;
      if (p.customer?.status === 'matched' && p.customer.heard && c.source === 'voice') body.heard_name = p.customer.heard;
      if (p.customer?.status === 'new') body.new_customer_name = p.customer.name;
    }
    try {
      const res = await api(path, { method: 'POST', body, confirmAdvance: shopData.confirmAdvance });
      c.state = 'saved';
      if (p.type === 'reverse') { p.target.reversed = true; c.afterBalance = res.customer?.balance_paise; }
      else if (path === '/api/stock') c.stockAfter = res.product.quantity;
      else {
        c.saved = res.transaction; c.afterBalance = res.customer?.balance_paise; c.customerName = res.customer?.name; c.stockLeft = res.stock; c.stockSkipped = res.stock_skipped;
        ctx.current.saved.push(Object.assign(res.transaction, { customer_name: res.customer?.name }));
        if (res.customer) ctx.current.lastCustomerId = res.customer.id;
      }
      bump();
      buzz([20, 60, 20]);
      await refresh();
      // a stock count said by voice: say it, then close (the Maal page shows the new count)
      if (isStock(p) && talk.current.open && (c.source === 'voice' || c.source === 'typed')) { speak(savedLine(c)); closeAfterStock(); return; }
      // a lodged bill is done: back to Home, where the day's total has moved, with Undo on a toast
      if (c.engine === 'bill' && talk.current.open) { closeTalk(); go('home'); }
      speak(savedLine(c));
      // Undo stays available for 6 s even after the sheet closes (reversal, never a delete).
      if (c.saved && !talk.current.open) {
        const x = c.saved;
        toastAdd({
          title: tr(savedLine(c), lang), description: [c.stockLeft && stockLine(c.stockLeft), skipLine(c.stockSkipped), x.bill_no ? `${t('bill')} ${billNo(x.bill_no)}` : null].filter(Boolean).join(' · '),
          onUndo: () => undoSave(c),
          onEdit: () => setSheet({ kind: 'entry', payload: editPayload(x) }),
        });
      }
    } catch (e) {
      if (e.network && p.type !== 'reverse' && enqueue({ path, body, cardId: c.id })) {
        c.state = 'queued';
        setPendingSync(queued().length);
        setOnline(false);
        bump();
        speak(STR.queuedNote);
        return;
      }
      if (e.network && p.type !== 'reverse') e.message = t('storageFailed');
      c.state = 'failed'; c.error = e.message; bump();
      buzz(250);
      speak({ hi: 'सेव नहीं हुआ। ' + e.message, hinglish: 'Save nahi hua. ' + e.message, en: 'Not saved. ' + e.message });
    }
  }

  function closeAfterStock() {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => { if (!unresolved().length) closeTalk(); }, 1400);
  }

  /** One-tap fix on a saved line: cash <-> UPI, or udhaar -> paise aaye. A correction (the
   *  original stays in the record), never an edit in place. */
  async function switchSaved(c, changes) {
    const x = c.saved;
    if (!x || x.reversed) return;
    try {
      const res = await api(`/api/transactions/${x.id}/correct`, { method: 'POST', confirmAdvance: shopData.confirmAdvance, body: { request_id: rid(), reason: 'Counter switch', changes } });
      c.saved = res.transaction;
      c.p = { ...c.p, type: res.transaction.type, payment_mode: res.transaction.payment_mode, issues: (c.p.issues || []).filter((i) => !/_assumed$/.test(i.code)) };
      c.afterBalance = res.customer?.balance_paise ?? c.afterBalance;
      buzz(20); bump(); await refresh();
    } catch (e) { showToast(e.message); }
  }

  /** A saved line changed from its detail sheet (price, how they paid, removed): show the new one. */
  function replaceSaved(c, tx) {
    c.saved = tx;
    if (!tx.reversed) c.p = { ...c.p, type: tx.type, payment_mode: tx.payment_mode, amount: tx.amount_paise / 100, items: tx.items?.length > 1 ? tx.items : c.p.items, issues: (c.p.issues || []).filter((i) => !/_assumed$/.test(i.code)) };
    bump();
  }

  /** "Cheeni (Sugar): 10 kg left" after a sale took it out of stock. */
  function stockLine(p) {
    const nm = p.name.split(' (')[0];
    const q = +Number(p.quantity).toFixed(2);
    return tr({ hi: `${nm}: ${q} ${p.unit} बचा${p.is_low ? ' · कम है' : ''}`, hinglish: `${nm}: ${q} ${p.unit} bacha${p.is_low ? ' · kam hai' : ''}`, en: `${nm}: ${q} ${p.unit} left${p.is_low ? ' · running low' : ''}`, ta: `${nm}: ${q} ${p.unit}` }, lang);
  }

  return { save, switchSaved, replaceSaved };
}
