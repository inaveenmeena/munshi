// The demo shop: six weeks of made-up kirana activity at real times of day (counter sales with bill
// lines, udhaar and paybacks, expenses, restocks, supplier orders, bills and payments, a few undone
// entries) plus edge cases for testing. Every row goes through the ledger, so balances, stock and
// bill numbers stay consistent. Same seed, same shop. Used by Settings > Demo data and scripts/reset-demo.js.
import { istDate } from './time.js';
import { advanceIssue } from './advance.js';
import * as L from './ledger.js';

const DAYS = 42;

// ------------------------------------------------------------------ the shelf
// [key, name, aliases, unit, rate ₹, sold a day, usual quantities, low mark, supplier, restocked till the end]
const SHELF = [
  ['doodh', 'Amul Taaza Doodh 500ml', ['doodh', 'milk', 'dudh', 'दूध'], 'packet', 28, 14, [1, 1, 2], 20, 'amul', true],
  ['bread', 'Bread', ['bread', 'pav', 'ब्रेड'], 'packet', 45, 3, [1], 6, 'amul', false],
  ['dahi', 'Amul Dahi 400g', ['dahi', 'curd', 'दही'], 'packet', 35, 3, [1], 6, 'amul', true],
  ['anda', 'Anda (Eggs)', ['anda', 'ande', 'egg', 'eggs', 'अंडा'], 'piece', 7, 20, [6, 6, 12], 30, 'amul', true],
  ['cheeni', 'Cheeni (Sugar)', ['cheeni', 'chini', 'shakkar', 'sugar', 'चीनी'], 'kg', 46, 3.5, [0.5, 1, 1, 2], 10, 'gupta', false],
  ['chawal', 'Chawal (Rice)', ['chawal', 'rice', 'चावल'], 'kg', 62, 4, [1, 2, 5], 15, 'gupta', true],
  ['atta', 'Atta', ['atta', 'aata', 'flour', 'आटा'], 'kg', 42, 5, [1, 2, 5, 5, 10], 15, 'gupta', false],
  ['dal', 'Toor Dal', ['dal', 'daal', 'toor', 'arhar', 'दाल'], 'kg', 145, 1.6, [0.5, 1, 1], 5, 'gupta', true],
  ['moong', 'Moong Dal', ['moong', 'moong dal', 'मूंग'], 'kg', 125, 0.8, [0.5, 1], 4, 'gupta', true],
  ['besan', 'Besan', ['besan', 'gram flour', 'बेसन'], 'kg', 92, 0.6, [0.5, 1], 3, 'gupta', true],
  ['poha', 'Poha', ['poha', 'पोहा'], 'kg', 70, 0.7, [0.5, 1], 3, 'gupta', true],
  ['gud', 'Gud (Jaggery)', ['gud', 'gur', 'jaggery', 'गुड़'], 'kg', 60, 0.6, [0.5, 1], 3, 'gupta', true],
  ['tel', 'Sarson Tel (Oil)', ['tel', 'oil', 'sarson', 'तेल'], 'litre', 168, 1.3, [1], 5, 'sharma', false],
  ['refined', 'Fortune Refined Oil', ['refined', 'fortune', 'refined tel'], 'litre', 145, 1, [1], 4, 'sharma', true],
  ['ghee', 'Amul Ghee 500ml', ['ghee', 'घी'], 'packet', 315, 0.4, [1], 3, 'sharma', true],
  ['namak', 'Namak (Salt)', ['namak', 'salt', 'नमक'], 'packet', 25, 2, [1], 10, 'hul', true],
  ['chai', 'Chai Patti (Tea)', ['chai patti', 'chaipatti', 'patti', 'tea', 'चाय'], 'packet', 125, 1.4, [1], 5, 'hul', false],
  ['maggi', 'Maggi', ['maggi', 'noodles', 'मैगी'], 'packet', 14, 7, [1, 2, 2, 4], 20, 'hul', true],
  ['biscuit', 'Parle-G Biscuit', ['parle', 'parle g', 'biscuit', 'बिस्किट'], 'packet', 10, 9, [1, 2, 3], 20, 'hul', true],
  ['sabun', 'Lifebuoy Sabun', ['sabun', 'soap', 'lifebuoy', 'साबुन'], 'piece', 38, 2.5, [1, 2, 3], 10, 'hul', true],
  ['surf', 'Surf Excel 1kg', ['surf', 'surf excel', 'detergent', 'सर्फ'], 'packet', 128, 0.8, [1], 4, 'hul', true],
  ['colgate', 'Colgate 200g', ['colgate', 'toothpaste', 'मंजन'], 'piece', 98, 0.5, [1], 3, 'hul', true],
  ['haldi', 'Haldi Powder 100g', ['haldi', 'turmeric', 'हल्दी'], 'packet', 34, 0.6, [1], 4, 'hul', true],
  ['mirchi', 'Lal Mirch Powder 100g', ['mirchi', 'lal mirch', 'chilli', 'मिर्च'], 'packet', 42, 0.5, [1], 4, 'hul', true],
  ['agarbatti', 'Agarbatti', ['agarbatti', 'incense', 'अगरबत्ती'], 'packet', 30, 0.4, [1], 3, 'hul', true],
  // never sold: Maal shows it with no sales yet
  ['kesar', 'Kesar 1g', ['kesar', 'saffron', 'केसर'], 'piece', 250, 0, [1], 2, 'hul', true],
];
const SUPPLIERS = {
  gupta: { name: 'Gupta Wholesale', phone: '9000000101', credit: true },   // grains on credit, paid every week or two
  sharma: { name: 'Sharma Oil Depot', phone: '9000000102', credit: false },
  amul: { name: 'Amul Dairy Agency', phone: '9000000103', credit: false },  // milk comes every morning, paid on the spot
  hul: { name: 'Hindustan Distributors', phone: '9000000104', credit: true },
};

// ------------------------------------------------------------------ the people
const PEOPLE = [
  // [name, note, how they keep their khata]
  ['Ramesh Sharma', 'Gali no. 3', 'regular'], ['Sunita Devi', 'School teacher', 'regular'], ['Imran Khan', 'Auto wale', 'regular'],
  ['Lakshmi Amma', 'Mandir ke saamne', 'regular'], ['Gopal Yadav', 'Chai ki tapri', 'regular'], ['Neha Gupta', 'Flat 204, Shanti Apt', 'regular'],
  ['Arjun Mehta', 'Naya ghar, Sector 4', 'regular'], ['Pooja Singh', 'Beauty parlour', 'regular'],
  ['Fatima Begum', 'Masjid ke paas', 'amber'], ['Anil Verma', 'Gali no. 4', 'amber'], ['Kavita Joshi', 'Tuition wali', 'amber'], ['Rajesh Kumar', 'Doodh wale', 'amber'],
  ['Deepak Yadav', 'Auto stand', 'red'], ['Mohan Lal', 'Purana grahak', 'red'], ['Suresh Patel', 'Mistri', 'red'], ['Vikram Chauhan', 'Security guard', 'red'],
  ['Abhinav Rao', 'College wala', 'new'], ['Sana Sheikh', 'Naye kirayedar', 'new'], ['Harish Nair', 'Bank wale', 'new'], ['Meena Kumari', 'Silai centre', 'new'],
  ['Prakash Jha', 'Hardware dukaan', 'settled'], ['Ritu Agarwal', 'Gali no. 1', 'settled'], ['Sanjay Mishra', 'Kirana ke peeche', 'settled'],
  ['Geeta Bai', 'Sabzi wali', 'settled'], ['Ashok Tiwari', 'Retired teacher', 'settled'],
  ['Dr. Kapoor', 'Clinic', 'advance'],
  // edge cases: a name in Devanagari, a very long name and note, one big order, no phone number
  ['सुनील वर्मा', 'Doodh wale bhaiya', 'regular'], ['Venkataraman Subramaniam Iyer', 'Flat 1102, Green Valley Society, Phase 2', 'amber'],
  ['Bittu Caterers', 'Shaadi ka order', 'big'], ['Chhotu ki Maa', '', 'nophone'],
];

/** Deletes every entry, customer, item and supplier. Undo links go first so the foreign keys let go. */
export function clearBook(db) {
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM inventory_events; DELETE FROM transaction_items; UPDATE transactions SET reversed_by_id = NULL; DELETE FROM transactions; DELETE FROM products; DELETE FROM customers; DELETE FROM supplier_entries; DELETE FROM suppliers; DELETE FROM day_closes;');
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

/** True when the book holds the demo shop (its entries carry a demo- request id). */
export const hasDemo = (db) => !!db.prepare("SELECT 1 FROM transactions WHERE request_id LIKE 'demo-%' LIMIT 1").get();

/** Fills an empty book with the demo shop, up to the present minute of today. Returns a short count. */
export function fillDemo(db, { seed = 23 } = {}) {
  let s = seed;
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const between = (a, b) => a + rnd() * (b - a);
  const int = (a, b) => Math.floor(between(a, b + 1));
  const poisson = (m) => { let k = 0, p = 1; const e = Math.exp(-m); do { k++; p *= rnd(); } while (p > e); return k - 1; };
  const weighted = (items, w) => { let r = rnd() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; } return items.at(-1); };

  // ------------------------------------------------------------------ time
  const today = istDate();
  const day = (ago) => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ago); return d.toISOString().slice(0, 10); };
  const pad = (n) => String(Math.floor(n)).padStart(2, '0');
  const at = (date, min) => new Date(`${date}T${pad(min / 60)}:${pad(min % 60)}:${pad(int(0, 59))}+05:30`).toISOString();
  const nowMin = (() => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()); return +p.find((x) => x.type === 'hour').value * 60 + +p.find((x) => x.type === 'minute').value; })();
  // a counter's day: a morning rush for milk and bread, a quiet afternoon, a long evening
  const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
  const HOUR_W = [5, 8, 7, 5, 3, 3, 2, 2, 3, 4, 7, 9, 10, 8, 4];
  const saleMin = () => weighted(HOURS, HOUR_W) * 60 + between(0, 59);

  const start = day(DAYS);
  const startIso = at(start, 7 * 60);
  let rid = 0;
  const req = (tag) => `demo-${tag}-${String(++rid).padStart(6, '0')}`;
  const stampTxn = (id, iso) => {
    db.prepare('UPDATE transactions SET created_at=?, updated_at=? WHERE id=?').run(iso, iso, id);
    db.prepare('UPDATE inventory_events SET created_at=? WHERE transaction_id=?').run(iso, id);
  };

  // products, suppliers, customers
  const P = {};
  for (const [key, name, aliases, unit, rate, perDay, qtys, low, sup, keep] of SHELF) {
    const p = L.createProduct(db, { name, unit, quantity: Math.max(4, Math.round(perDay * between(14, 24))), low_threshold: low, aliases });
    db.prepare('UPDATE products SET created_at=?, updated_at=? WHERE id=?').run(startIso, startIso, p.id);
    P[key] = { id: p.id, name, unit, rate, perDay, qtys, low, sup, keep };
  }
  const keyOf = Object.fromEntries(Object.entries(P).map(([k, p]) => [p.id, k]));
  const SUP = {};
  for (const [k, v] of Object.entries(SUPPLIERS)) {
    L.saveSupplier(db, { name: v.name, phone: v.phone });
    SUP[k] = { ...v, id: db.prepare('SELECT id FROM suppliers WHERE name=?').get(v.name).id };
    db.prepare('UPDATE suppliers SET created_at=? WHERE id=?').run(startIso, SUP[k].id);
  }
  const C = PEOPLE.map(([name, note, kind], i) => {
    const c = L.createCustomer(db, { name, note, phone: kind === 'nophone' ? undefined : `90000${String(20001 + i).padStart(5, '0')}` });
    db.prepare('UPDATE customers SET created_at=? WHERE id=?').run(startIso, c.id);
    return { id: c.id, name, kind, bal: 0 };
  });

  // ------------------------------------------------------------------ helpers that write
  const qtyNow = (key) => db.prepare('SELECT quantity FROM products WHERE id=?').get(P[key].id).quantity;
  const line = (key) => {
    const p = P[key]; const quantity = pick(p.qtys);
    return { product_id: p.id, quantity, unit: p.unit, rate: p.rate, amount: Math.round(p.rate * quantity) };
  };
  // a bill only sells what is on the shelf
  const inStock = (lines) => lines.filter((l) => qtyNow(keyOf[l.product_id]) >= l.quantity);
  const SAY = (lines, amt) => (lines.length === 1
    ? `${lines[0].quantity} ${lines[0].unit} ${P[keyOf[lines[0].product_id]].name.split(' (')[0].toLowerCase()} ${amt} rupaye`
    : `${lines.length} cheezein, total ${amt}`);
  const entry = (date, min, input) => {
    const r = L.createTransaction(db, { request_id: req(input.type), business_date: date, ...input }, { today });
    stampTxn(r.transaction.id, at(date, min));
    return r.transaction;
  };
  const meta = () => (rnd() < 0.4
    ? { source: 'voice', device: pick(['Counter phone', 'Counter phone', 'Ghar ka phone']), language: pick(['hinglish', 'hinglish', 'hi']) }
    : { source: pick(['typed', 'manual']), device: 'Counter phone' });

  // khata plans: who buys on udhaar when, and when they pay
  const plan = {}; // date -> [[minute, fn]]
  const later = (ago, min, fn) => { const d = day(ago); (plan[d] ||= []).push([min, fn]); };
  const credit = (c, ago) => later(ago, saleMin(), (date, min) => {
    const lines = inStock(Array.from({ length: int(1, 3) }, () => line(pick(Object.keys(P).filter((k) => P[k].perDay > 0)))));
    const t = entry(date, min, { type: 'credit_sale', customer_id: c.id, ...(lines.length ? { items: lines } : { amount: int(8, 45) * 10, note: pick(['Ghar ka saamaan', 'Mahine ka raashan', 'Doodh ka hisaab']) }), ...meta() });
    c.bal += t.amount_paise;
  });
  const payback = (c, ago, share, mode) => later(ago, saleMin(), (date, min) => {
    const amt = share === 'all' ? c.bal / 100 : share === 'over' ? c.bal / 100 + 500 : Math.round((c.bal / 100) * share / 10) * 10;
    if (amt <= 0) return;
    const confirmedAdvance = advanceIssue({ type: 'collection', amount: amt, customer: { ...c, status: 'matched', balance_paise: c.bal } })?.key;
    const t = entry(date, min, { type: 'collection', customer_id: c.id, amount: amt, confirmedAdvance, payment_mode: mode || pick(['cash', 'upi', 'upi']), ...meta() });
    c.bal -= t.amount_paise;
  });
  for (const c of C) {
    if (c.kind === 'regular') {
      for (let ago = DAYS - int(0, 6); ago >= 0; ago -= int(2, 5)) credit(c, ago);
      for (let ago = DAYS - int(6, 10); ago >= 1; ago -= int(7, 11)) payback(c, ago, pick([0.5, 0.7, 1, 'all']));
    } else if (c.kind === 'amber' || c.kind === 'red') {
      // an old khata paid off once, then udhaar again that has not come back: the age counts
      // from the oldest unpaid udhaar, so amber lands at 8-13 days and red at 16-36
      const stop = c.kind === 'amber' ? int(8, 11) : int(16, 34);
      for (let ago = DAYS - int(0, 4); ago > stop + 3; ago -= int(3, 6)) credit(c, ago);
      payback(c, stop + 3, 'all');
      credit(c, stop + int(1, 2)); credit(c, stop);
    } else if (c.kind === 'new' || c.kind === 'nophone') {
      // not today: before the shop opens today has no entries, and a new customer must have one
      credit(c, int(1, 4));
      if (rnd() < 0.5) credit(c, 1);
    } else if (c.kind === 'settled') {
      const last = int(1, 20);
      for (let ago = last + int(8, 16); ago > last; ago -= int(3, 6)) credit(c, ago);
      payback(c, last, 'all');
    } else if (c.kind === 'big') {
      // one large order on udhaar, a small part paid since
      later(33, 11 * 60 + 20, (date, min) => { const t = entry(date, min, { type: 'credit_sale', customer_id: c.id, amount: 12500, note: 'Shaadi ka raashan', source: 'typed', device: 'Counter phone' }); c.bal += t.amount_paise; });
      payback(c, 20, 0.2, 'upi');
    } else if (c.kind === 'advance') {
      credit(c, int(15, 20)); credit(c, int(9, 13));
      payback(c, int(3, 6), 'over', 'upi');
    }
  }

  // a supplier entry at a set time (a payment also writes its cash-out row; that gets the same time)
  const supEntry = (sk, d, min, input) => {
    const r = req(`sup-${sk}`);
    L.addSupplierEntry(db, SUP[sk].id, { request_id: r, ...input }, d);
    const iso = at(d, min);
    db.prepare('UPDATE supplier_entries SET created_at=? WHERE request_id=?').run(iso, r);
    const pay = db.prepare('SELECT id FROM transactions WHERE request_id=?').get(`${r}-pay`);
    if (pay) stampTxn(pay.id, iso);
  };

  // ------------------------------------------------------------------ the days
  const undone = [];
  for (let ago = DAYS; ago >= 0; ago--) {
    const date = day(ago);
    const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
    const busy = (dow === 0 ? 1.3 : dow === 6 ? 1.12 : 1) * (1 + (DAYS - ago) * 0.01) * (ago === 17 ? 1.6 : 1); // Sundays, slow growth, one festival day
    const ev = [...(plan[date] || [])];

    // mornings: milk every day, the rest when the shelf runs low
    ev.push([between(7 * 60 + 5, 7 * 60 + 40), (d, m) => {
      const lines = ['doodh', 'dahi', 'bread', 'anda'].filter((k) => (P[k].keep || ago > 9) && qtyNow(k) < P[k].perDay * 9)
        .map((k) => { const q = Math.round(P[k].perDay * between(8, 10)); return { product_id: P[k].id, quantity: q, unit: P[k].unit, amount: Math.round(q * P[k].rate * 0.86) }; });
      if (lines.length) entry(d, m, { type: 'stock_purchase', items: lines, supplier: SUP.amul.name, payment_mode: pick(['cash', 'upi']), note: 'Subah ka maal' });
    }]);
    ev.push([between(9 * 60 + 30, 11 * 60), (d, m) => {
      for (const sk of ['gupta', 'sharma', 'hul']) {
        // items that stop being restocked run low near the end, so Maal has something to order
        const keys = Object.keys(P).filter((k) => P[k].sup === sk && P[k].perDay > 0 && (P[k].keep || ago > 11) && qtyNow(k) < Math.max(P[k].low * 1.2, P[k].perDay * 14));
        if (!keys.length) continue;
        const lines = keys.map((k) => { const p = P[k]; const q = p.unit === 'kg' || p.unit === 'litre' ? Math.ceil(p.perDay * between(14, 22) / 5) * 5 : Math.ceil(p.perDay * between(14, 22)); return { k, q, cost: Math.round(q * p.rate * 0.85) }; });
        const total = lines.reduce((a, l) => a + l.cost, 0);
        if (ago >= 1) supEntry(sk, day(ago + 1), 20 * 60 + between(0, 50), { kind: 'order', text: `Order\n${lines.map((l) => `• ${P[l.k].name.split(' (')[0]}: ${l.q} ${P[l.k].unit}`).join('\n')}` }); // sent on WhatsApp the evening before
        if (SUP[sk].credit) {
          // goods come on credit: stock goes up, the supplier's bill waits to be paid
          for (const l of lines) {
            const r = req('stock');
            L.adjustStock(db, { request_id: r, product_id: P[l.k].id, kind: 'add', quantity: l.q, note: `${SUP[sk].name} se aaya` });
            db.prepare('UPDATE inventory_events SET created_at=? WHERE request_id=?').run(at(d, m), r);
          }
          supEntry(sk, d, m, { kind: 'bill', amount: total });
        } else {
          entry(d, m, { type: 'stock_purchase', items: lines.map((l) => ({ product_id: P[l.k].id, quantity: l.q, unit: P[l.k].unit, amount: l.cost })), supplier: SUP[sk].name, payment_mode: pick(['cash', 'upi']) });
        }
      }
    }]);
    // paying the credit suppliers back, in parts (one a little ahead)
    if (ago % 9 === 4) ev.push([between(16 * 60, 17 * 60), (d, m) => {
      for (const [sk, frac] of [['gupta', 0.75], ['hul', 1.08]]) {
        const owed = L.listSuppliers(db).find((x) => x.id === SUP[sk].id)?.owed_paise || 0;
        const amt = Math.round(((owed / 100) * frac) / 100) * 100;
        if (amt > 0) supEntry(sk, d, m, { kind: 'paid', amount: amt, payment_mode: pick(['upi', 'cash']) });
      }
    }]);

    // the counter: billed sales with lines, and quick loose sales
    const lines = [];
    for (const k of Object.keys(P)) {
      const n = poisson((P[k].perDay * busy) / (P[k].qtys.reduce((a, b) => a + b, 0) / P[k].qtys.length));
      for (let i = 0; i < n; i++) lines.push(k);
    }
    lines.sort(() => rnd() - 0.5);
    while (lines.length) {
      const bill = lines.splice(0, weighted([1, 2, 3, 4], [5, 4, 2, 1]));
      ev.push([saleMin(), (d, m) => {
        const ls = inStock(bill.map(line));
        if (!ls.length) return;
        const amt = ls.reduce((a, l) => a + l.amount, 0);
        const mt = meta();
        const t = entry(d, m, { type: 'cash_sale', items: ls, payment_mode: weighted(['cash', 'upi'], [55, 45]), ...mt,
          ...(mt.source === 'voice' ? { transcript: SAY(ls, amt) } : {}), ...(rnd() < 0.03 ? { confidence: 'check' } : {}) });
        if (rnd() < 0.006) undone.push([t, d, m]);
      }]);
    }
    for (let i = poisson(12 * busy); i > 0; i--) {
      ev.push([saleMin(), (d, m) => {
        const amt = weighted([10, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300], [6, 8, 6, 5, 6, 4, 3, 4, 2, 2, 2, 1, 1]);
        entry(d, m, { type: 'cash_sale', amount: amt, payment_mode: weighted(['cash', 'upi'], [65, 35]), note: pick([null, null, 'Khulla saamaan', 'Toffee, chips', 'Cold drink', 'Pan masala', 'Recharge']), ...meta() });
      }]);
    }

    // what the shop spends
    ev.push([between(10 * 60, 17 * 60), (d, m) => entry(d, m, { type: 'expense', amount: pick([30, 40, 50, 60, 80]), category: 'chai-nashta', payment_mode: 'cash' })]);
    if (dow === 1) ev.push([between(11 * 60, 13 * 60), (d, m) => entry(d, m, { type: 'expense', amount: int(15, 35) * 10, category: 'transport', payment_mode: 'cash', note: 'Mandi se maal laana' })]);
    if (dow === 3) ev.push([between(12 * 60, 14 * 60), (d, m) => entry(d, m, { type: 'expense', amount: pick([180, 240, 320]), category: 'packaging', payment_mode: 'cash', note: 'Thaili aur kagaz' })]);
    if (date.endsWith('-01')) {
      ev.push([10 * 60 + 15, (d, m) => entry(d, m, { type: 'expense', amount: 9000, category: 'rent', payment_mode: 'upi', note: 'Dukaan ka kiraya' })]);
      ev.push([19 * 60, (d, m) => entry(d, m, { type: 'expense', amount: 7000, category: 'salary', payment_mode: 'cash', note: 'Chhotu ki tankhwah' })]);
    }
    if (date.endsWith('-10')) ev.push([12 * 60, (d, m) => entry(d, m, { type: 'expense', amount: int(1600, 2400), category: 'electricity', payment_mode: 'upi', note: 'Bijli ka bill' })]);
    if (date.endsWith('-15')) ev.push([18 * 60, (d, m) => entry(d, m, { type: 'expense', amount: 299, category: 'phone-internet', payment_mode: 'upi', note: 'Jio recharge' })]);
    if (ago === 23) ev.push([15 * 60, (d, m) => entry(d, m, { type: 'expense', amount: 650, category: 'repair', payment_mode: 'cash', note: 'Fridge ki repair' })]);

    // in time order; today stops at the present minute
    ev.sort((a, b) => a[0] - b[0]);
    for (const [min, fn] of ev) {
      if (ago === 0 && min > nowMin - 2) continue;
      fn(date, Math.min(min, 22 * 60 - 1));
    }
  }

  // a few slips, undone a couple of minutes later, so the struck-out look has something to show
  for (const [t, d, m] of undone.slice(0, 4)) {
    const r = L.reverseTransaction(db, t.id, { request_id: req('undo'), reason: 'Galti se likha' });
    stampTxn(r.reversal.id, at(d, m + 2));
  }

  const n = (sql) => db.prepare(sql).get().n;
  return {
    days: DAYS + 1, today,
    entries: n('SELECT COUNT(*) n FROM transactions'),
    sales: n("SELECT COUNT(*) n FROM transactions WHERE type='cash_sale'"),
    customers: C.length, items: Object.keys(P).length, suppliers: Object.keys(SUP).length,
  };
}
