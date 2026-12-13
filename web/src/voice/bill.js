import { tr } from '../i18n.js';
import { rid } from '../lib.js';
import { UNITS } from '../lineMath.js';
import { billReady } from '../saveSafety.js';

export function createBill({ lang, bump, talk, feed, shopData, session, saves }) {
  const { data } = shopData;
  const { setMic, listener, counter } = session;
  const { save } = saves;

  const billing = (source) => talk.current.open && !talk.current.stockMode && (source === 'voice' || source === 'typed');

  /** The bill lines one sale proposal stands for. */
  function linesOf(p) {
    const check = (p.issues || []).some((i) => i.code === 'amount_unusual' || i.code === 'amount_ambiguous');
    const amt = (p.issues || []).some((i) => i.code === 'amount_ambiguous') ? null : p.amount;
    let add;
    if (p.items?.length && amt != null && p.items.some((i) => i.amount == null)) {
      // "2 kilo cheeni aur 1 Maggi, 110": one price for the lot
      add = [{ id: rid(), name: p.items.map((i) => `${i.quantity ?? ''} ${String(i.name || i.product?.name || '').split(' (')[0]}`.trim()).join(', '), items: p.items, amount: amt, check }];
    } else if (p.items?.length) {
      add = p.items.map((i) => ({ id: rid(), name: i.name || i.product?.name, product: i.product || null, quantity: i.quantity ?? null, unit: i.unit || i.product?.unit || null, amount: i.amount ?? null, learned: !!i.learned, check }));
    } else if (p.product) {
      add = [{ id: rid(), name: p.product.name, product: p.product, quantity: p.quantity ?? null, unit: p.unit || p.product.unit || null, amount: amt, learned: (p.issues || []).some((i) => i.code === 'price_learned'), check }];
    } else {
      add = [{ id: rid(), name: tr({ hi: 'सामान', hinglish: 'Saamaan', en: 'Goods', ta: 'Goods' }, lang), amount: amt, check }];
    }
    return add;
  }
  function addToBill(p, text) {
    const b = talk.current.bill || (talk.current.bill = { lines: [], mode: null, modeSaid: false, customer: null, texts: [] });
    b.texts.push(text);
    for (const l of linesOf(p)) {
      // "atta 45" after "1 kilo atta": the price of the line already there, not a second line
      const same = l.product && l.amount != null && b.lines.find((x) => x.product?.id === l.product.id && x.amount == null && (l.quantity == null || x.quantity == null || x.quantity === l.quantity));
      // each line keeps the words it came from, so the bill can show what was heard
      if (same) { same.amount = l.amount; same.check = l.check; same.said = text; } else b.lines.push({ ...l, said: text });
    }
    const said = p.payment_mode && !(p.issues || []).some((i) => i.code === 'mode_assumed' || i.code === 'mode_unclear');
    if (p.type === 'credit_sale') { b.mode = 'udhaar'; b.modeSaid = true; b.customer = p.customer; }
    else if (said) { b.mode = p.payment_mode === 'credit' ? 'udhaar' : p.payment_mode; b.modeSaid = true; }
    else if (!b.mode) b.mode = p.payment_mode === 'upi' ? 'upi' : 'cash';
  }
  /** Spoken corrections to lines already on the bill: remove one, or set its count, rate or price. */
  function applyEdits(edits, text) {
    const r2 = (n) => Math.round(n * 100) / 100;
    editBill((b) => {
      for (const e of edits) {
        const l = b.lines.find((x) => x.id === e.id);
        if (!l) continue;
        if (e.op === 'remove') { b.lines = b.lines.filter((x) => x !== l); continue; }
        const known = data.products.find((p) => p.id === l.product?.id)?.price ?? null;
        let rate = l.quantity > 0 && l.amount != null ? l.amount / l.quantity : known;
        if (e.quantity != null) {
          // "500 gram" on a line counted in kilos: the rate moves to the new unit
          const from = UNITS[l.unit]; const to = e.unit && e.unit !== l.unit ? UNITS[e.unit] : null;
          if (rate != null && from && to && from.base === e.unit) rate = rate / from.factor;
          else if (rate != null && from && to && to.base === l.unit) rate = rate * to.factor;
          l.quantity = e.quantity; if (e.unit) l.unit = e.unit;
          delete l.items;
        }
        if (e.rate != null) l.amount = r2(e.rate * (l.quantity > 0 ? l.quantity : 1));
        else if (e.amount != null) l.amount = e.amount;
        else if (e.quantity != null && rate != null) l.amount = r2(rate * l.quantity);
        l.check = false; l.said = text; l.fixed = Date.now();
      }
    });
  }
  const billTotal = (b) => Math.round((b?.lines || []).reduce((a, l) => a + (l.amount || 0), 0) * 100) / 100;
  /** Change the open bill; `create` starts one when there is none (an item added by hand). */
  function editBill(fn, create = false) {
    if (!talk.current.bill && create) talk.current.bill = { lines: [], mode: 'cash', modeSaid: false, customer: null, texts: [] };
    const b = talk.current.bill; if (!b) return; fn(b); if (!b.lines.length) talk.current.bill = null; bump();
  }
  /** Write the whole bill as one sale with one way of paying. */
  function lodgeBill() {
    const b = talk.current.bill;
    if (!billReady(b)) return;
    if (listener.current) { listener.current.abort(); listener.current = null; setMic('idle'); }
    counter.current.hold = false;
    const items = b.lines.flatMap((l) => (l.items ? l.items.map((i) => ({ ...i, amount: null, rate: null })) : [{ product: l.product, name: l.name, quantity: l.quantity, unit: l.unit, amount: l.amount, rate: l.quantity ? Math.round((l.amount / l.quantity) * 100) / 100 : null }]));
    const udhaar = b.mode === 'udhaar';
    const p = {
      type: udhaar ? 'credit_sale' : 'cash_sale', payment_mode: udhaar ? 'credit' : b.mode, amount: billTotal(b), items,
      customer: udhaar ? b.customer : { status: 'none' }, business_date: undefined, issues: b.lines.some((l) => l.check || l.learned) ? [{ code: 'checked_on_bill', field: 'amount', blocking: false }] : [],
    };
    const c = { kind: 'card', id: rid(), p, state: 'pending', request_id: rid(), source: 'voice', transcript: b.texts.join(' · '), engine: 'bill' };
    talk.current.bill = null;
    feed().push(c);
    save(c.id);
  }

  return { billing, linesOf, addToBill, applyEdits, billTotal, editBill, lodgeBill };
}
