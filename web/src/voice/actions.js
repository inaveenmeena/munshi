import { STR, TYPE, tr } from '../i18n.js';
import { api, enqueue, queued, inr, rid, buzz, billNo, editPayload, tour } from '../lib.js';

export function createActions({ lang, setSheet, bump, t, L, showToast, toastAdd, shopData }) {
  const { setOnline, setPendingSync, refresh } = shopData;

  /** Save from a form, Touch mode or a khata button. Offline, the entry waits on this phone
   *  and is sent with the same request_id later. Returns the server reply, or null if queued. */
  async function post(path, body) {
    try { return await api(path, { method: 'POST', body, confirmAdvance: shopData.confirmAdvance }); } catch (e) {
      if (!e.network) throw e;
      if (!enqueue({ path, body })) throw new Error(t('storageFailed'));
      setPendingSync(queued().length);
      setOnline(false);
      buzz([20, 60, 20]);
      showToast(tr(STR.queuedNote, lang));
      return null;
    }
  }

  /** WhatsApp (or the phone's share sheet) with ready text. */
  async function share(text) {
    try {
      // the phone's own share sheet: WhatsApp, SMS, Telegram, anything. Without one, copy to paste anywhere.
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); showToast(L({ en: 'Copied. Paste it in any app', hi: 'कॉपी हो गया, किसी भी ऐप में पेस्ट करें', hinglish: 'Copy ho gaya, kisi bhi app mein paste karein' })); }
    } catch (e) { if (e?.name !== 'AbortError') showToast(L({ en: 'Could not share', hi: 'शेयर नहीं हो पाया', hinglish: 'Share nahi ho paya' }), true); }
  }
  /** WhatsApp straight to a saved number (91XXXXXXXXXX); with none, the phone's share sheet. */
  function whatsapp(phone, text) {
    if (tour.id) return showToast(t('demoNoWhatsapp'));
    if (!phone) return share(text);
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }
  /** Toast for an entry saved from a form or Touch mode: Undo (a reversal) and Edit (a correction). */
  // a sale in a unit the item is not counted in ("2 packet" of a kg item) leaves stock alone: say so
  function skipLine(sk) {
    if (!sk?.length) return null;
    const names = sk.map((i) => `${i.name} (${i.unit})`).join(', ');
    return tr({ en: `Stock not changed: ${names}`, hi: `स्टॉक नहीं बदला: ${names}`, hinglish: `Stock nahi badla: ${names}` }, lang);
  }
  function announce(res) {
    const x = res.transaction;
    buzz([20, 60, 20]);
    const who = res.customer?.name ? ` · ${res.customer.name}` : '';
    toastAdd({
      title: `${t('saved')}: ${tr(TYPE[x.type], lang)} ${inr(x.amount_paise)}${who}`, description: [skipLine(res.stock_skipped), x.bill_no ? `${t('bill')} ${billNo(x.bill_no)}` : null].filter(Boolean).join(' · ') || null,
      onUndo: () => (res.original ? undoEdit(x, res.original) : undoSave({ saved: x })),
      onEdit: () => setSheet({ kind: 'entry', payload: editPayload(x) }),
    });
  }

  // Undo of an edit puts the original values back (as one more correction), so nothing is lost.
  // The amount is sent only if the edit changed it: sending it clears the bill's line prices.
  async function undoEdit(x, o) {
    const changes = { type: o.type, customer_id: o.customer_id || null, category: o.category || null, business_date: o.business_date, payment_mode: o.payment_mode || undefined, supplier: o.supplier || undefined, due_date: o.due_date || undefined };
    if (o.amount_paise !== x.amount_paise) changes.amount = o.amount_paise / 100;
    try {
      await api(`/api/transactions/${x.id}/correct`, { method: 'POST', confirmAdvance: shopData.confirmAdvance, body: { request_id: rid(), reason: 'Undo edit', changes } });
      buzz(30); showToast(t('restored')); await refresh();
    } catch (e) { showToast(e.message); }
  }

  async function undoSave(c) {
    if (!c.saved || c.saved.reversed) return;
    c.saved.reversed = true; bump();
    try {
      await api(`/api/transactions/${c.saved.id}/reverse`, { method: 'POST', body: { request_id: rid(), reason: 'Undo after save' } });
      buzz(30);
      showToast(tr({ hi: 'वापस ले लिया — रिकॉर्ड में दर्ज है', hinglish: 'Wapas le liya — record mein darj hai', en: 'Undone — kept in the record', ta: 'திரும்பப் பெறப்பட்டது' }, lang));
      await refresh();
    } catch (e) { c.saved.reversed = false; bump(); showToast(e.message); }
  }

  return { post, share, whatsapp, skipLine, announce, undoSave };
}
