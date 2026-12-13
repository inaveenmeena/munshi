// The ledger is the source of truth. Every number MUNSHI shows or speaks is
// computed here from stored rows — never by the language model.
//
// Accounting rules (kept explicit so they can be tested):
//   cash_sale      -> sales += amt, cash_in += amt
//   credit_sale    -> sales += amt, customer outstanding += amt (no cash)
//   collection     -> customer outstanding -= amt, cash_in += amt (NOT a sale)
//   expense        -> expenses += amt (separate from sales)
//   stock_purchase -> stock outflow += amt (NOT a sale, NOT an operating expense)
//   reversal       -> new audit row; the original is stamped reversed_by_id and
//                     both drop out of every total. Nothing is deleted.
// Revenue is never labelled profit: we have no cost-of-goods data.

import { advanceIssue } from './advance.js';
import { newId, tx, TXN_TYPES } from './db.js';
import { istDate, addDays, isYmd } from './time.js';

export class LedgerError extends Error {
  constructor(code, message, field) {
    super(message);
    this.code = code;
    this.field = field;
  }
}

const ENTRY_TYPES = TXN_TYPES.filter((t) => t !== 'reversal');
const NEEDS_CUSTOMER = new Set(['credit_sale', 'collection']);
const MAX_PAISE = 1_00_00_000 * 100; // ₹1 crore per entry — anything bigger is almost surely a mishearing
export const EXPENSE_CATEGORIES = [
  'rent', 'electricity', 'salary', 'transport', 'chai-nashta', 'repair', 'packaging', 'phone-internet', 'other',
];

// Active = counts toward totals: not a reversal row and not reversed.
const ACTIVE = `type != 'reversal' AND reversed_by_id IS NULL`;

const nowIso = () => new Date().toISOString();

function parseJson(s, fallback) {
  try { return JSON.parse(s); } catch { return fallback; }
}

export function toPaise(input) {
  if (Number.isInteger(input.amount_paise)) return input.amount_paise;
  if (typeof input.amount !== 'number' && typeof input.amount !== 'string') return NaN;
  const r = Number(input.amount);
  if (!Number.isFinite(r)) return NaN;
  return Math.round(r * 100);
}

// ---------------------------------------------------------------- customers

export function listCustomers(db) {
  const rows = db.prepare(`
    SELECT c.*,
      COALESCE(SUM(CASE WHEN t.type='credit_sale' THEN t.amount_paise END),0)
      - COALESCE(SUM(CASE WHEN t.type='collection' THEN t.amount_paise END),0) AS balance_paise,
      MAX(t.business_date) AS last_activity
    FROM customers c
    LEFT JOIN transactions t ON t.customer_id = c.id AND t.type != 'reversal' AND t.reversed_by_id IS NULL
    WHERE c.removed_at IS NULL
    GROUP BY c.id
    ORDER BY balance_paise DESC, c.name`).all();
  const since = owedSince(db);
  return rows.map((r) => ({ ...hydrateCustomer(r), owed_since: r.balance_paise > 0 ? since.get(r.id) || r.last_activity : null }));
}

/**
 * Per customer who owes: the date of the oldest udhaar not yet paid back. Payments clear the
 * oldest udhaar first, so a small part payment does not make an old debt look new.
 */
function owedSince(db) {
  const rows = db.prepare(`SELECT customer_id, type, amount_paise, business_date FROM transactions
    WHERE type IN ('credit_sale','collection') AND customer_id IS NOT NULL AND ${ACTIVE}
    ORDER BY business_date, created_at, rowid`).all();
  const book = new Map(); // customer -> { lots: [[date, unpaid]], advance }
  for (const r of rows) {
    const b = book.get(r.customer_id) || book.set(r.customer_id, { lots: [], advance: 0 }).get(r.customer_id);
    let a = r.amount_paise;
    if (r.type === 'credit_sale') {
      const used = Math.min(a, b.advance); b.advance -= used; a -= used;
      if (a > 0) b.lots.push([r.business_date, a]);
    } else {
      while (a > 0 && b.lots.length) {
        const lot = b.lots[0]; const take = Math.min(a, lot[1]);
        lot[1] -= take; a -= take;
        if (!lot[1]) b.lots.shift();
      }
      b.advance += a;
    }
  }
  const since = new Map();
  for (const [id, b] of book) if (b.lots.length) since.set(id, b.lots[0][0]);
  return since;
}

function hydrateCustomer(r) {
  return { ...r, aliases: parseJson(r.aliases, []), is_sample: !!r.is_sample, balance_paise: r.balance_paise ?? 0 };
}

export function getCustomer(db, id) {
  const r = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!r) return null;
  return hydrateCustomer({ ...r, balance_paise: customerBalance(db, id) });
}

export function customerBalance(db, customerId) {
  const r = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN type='credit_sale' THEN amount_paise ELSE -amount_paise END),0) AS bal
    FROM transactions WHERE customer_id = ? AND type IN ('credit_sale','collection') AND reversed_by_id IS NULL`).get(customerId);
  return r.bal;
}

/** An Indian mobile number as WhatsApp wants it: 91 and ten digits. Throws on anything else. */
export function cleanPhone(raw) {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  if (!/^91[6-9]\d{9}$/.test(d)) throw new LedgerError('invalid_phone', 'Phone number should be a 10-digit mobile number', 'phone');
  return d;
}

/** A customer still on the khata with this name (case ignored), or null. */
function customerNamed(db, name) {
  const clean = String(name || '').trim().replace(/\s+/g, ' ');
  return db.prepare('SELECT id FROM customers WHERE removed_at IS NULL AND lower(name) = lower(?)').get(clean) || null;
}

// Check after the write lock is acquired, and after reversing the old row on corrections.
function entryCustomer(db, v, confirmedAdvance) {
  if (!NEEDS_CUSTOMER.has(v.type) && v.type !== 'cash_sale') return null;
  const name = v.new_customer_name?.trim().replace(/\s+/g, ' ');
  const id = v.customer_id || (name && customerNamed(db, name)?.id);
  if (v.type === 'collection') {
    const customer = id ? { ...getCustomer(db, id), status: 'matched' } : { name, status: 'new' };
    const issue = advanceIssue({ type: v.type, customer, amount: v.amount_paise / 100 });
    if (issue && issue.key !== confirmedAdvance) {
      const error = new LedgerError(issue.code, issue.message.hinglish, 'amount');
      error.advance = issue;
      throw error;
    }
  }
  return id || (name ? createCustomer(db, { name }).id : null);
}

export function createCustomer(db, { name, aliases = [], note = null, phone = null }) {
  const clean = String(name || '').trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 60) throw new LedgerError('invalid_name', 'Customer name must be 2–60 characters', 'name');
  if (customerNamed(db, clean)) throw new LedgerError('duplicate_name', 'A customer with this name is already on the khata', 'name');
  phone = phone ? cleanPhone(phone) : null;
  const id = newId('cus');
  db.prepare('INSERT INTO customers (id,name,aliases,note,phone,is_sample,created_at) VALUES (?,?,?,?,?,0,?)')
    .run(id, titleCase(clean), JSON.stringify(aliases), note, phone, nowIso());
  return getCustomer(db, id);
}

/** Voice heard "Rajo" and the shopkeeper picked Raju: keep "Rajo" so next time it matches at once. */
function learnAlias(db, id, heard) {
  const name = clip(String(heard).trim(), 40);
  const c = db.prepare('SELECT name, aliases FROM customers WHERE id=?').get(id);
  if (!c || name.length < 3) return;
  const aliases = parseJson(c.aliases, []);
  if ([c.name, ...aliases].some((a) => a.toLowerCase() === name.toLowerCase())) return;
  db.prepare('UPDATE customers SET aliases=? WHERE id=?').run(JSON.stringify([...aliases, name].slice(-12)), id);
}

/** Edit a customer's name, note and number. A changed name stays as an alias so voice still finds them. */
export function updateCustomer(db, id, { name, note, phone }) {
  const c = getCustomer(db, id);
  if (!c) throw new LedgerError('unknown_customer', 'Customer not found', 'customer_id');
  const clean = String(name ?? c.name).trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 60) throw new LedgerError('invalid_name', 'Customer name must be 2–60 characters', 'name');
  const same = customerNamed(db, clean);
  if (same && same.id !== id) throw new LedgerError('duplicate_name', 'A customer with this name is already on the khata', 'name');
  const next = titleCase(clean);
  const aliases = next.toLowerCase() !== c.name.toLowerCase() && !c.aliases.some((a) => a.toLowerCase() === c.name.toLowerCase()) ? [...c.aliases, c.name] : c.aliases;
  const n = note === undefined ? c.note : String(note || '').trim().slice(0, 80) || null;
  const p = phone === undefined ? c.phone : phone ? cleanPhone(phone) : null;
  db.prepare('UPDATE customers SET name=?, note=?, phone=?, aliases=? WHERE id=?').run(next, n, p, JSON.stringify(aliases), id);
  return getCustomer(db, id);
}

/** Take a settled customer off the khata. Hidden, not deleted, so past entries keep their name. */
export function removeCustomer(db, id) {
  const c = getCustomer(db, id);
  if (!c || c.removed_at) throw new LedgerError('unknown_customer', 'Customer not found', 'customer_id');
  if (c.balance_paise !== 0) throw new LedgerError('balance_open', 'Settle the balance before removing', 'customer_id');
  db.prepare('UPDATE customers SET removed_at=? WHERE id=?').run(nowIso(), id);
  return { ok: true };
}

/** Save or clear a customer's WhatsApp number (for udhaar reminders). */
export function setCustomerPhone(db, id, phone) {
  const p = phone ? cleanPhone(phone) : null;
  if (!db.prepare('UPDATE customers SET phone=? WHERE id=?').run(p, id).changes) throw new LedgerError('unknown_customer', 'Customer not found', 'customer_id');
  return getCustomer(db, id);
}

const OWED = `COALESCE((SELECT SUM(CASE kind WHEN 'bill' THEN amount_paise WHEN 'paid' THEN -amount_paise ELSE 0 END)
  FROM supplier_entries e WHERE e.supplier_id = s.id), 0)`;

/** Suppliers with what the shop owes each and when it last sent them an order. */
export function listSuppliers(db) {
  return db.prepare(`SELECT s.*, ${OWED} AS owed_paise,
    (SELECT MAX(business_date) FROM supplier_entries e WHERE e.supplier_id = s.id AND kind = 'order') AS last_order
    FROM suppliers s ORDER BY lower(s.name)`).all();
}

/** One supplier and everything that happened with them, newest first. */
export function getSupplier(db, id) {
  const s = db.prepare(`SELECT s.*, ${OWED} AS owed_paise FROM suppliers s WHERE id = ?`).get(id);
  if (!s) throw new LedgerError('unknown_supplier', 'Supplier not found', 'supplier_id');
  const entries = db.prepare(`SELECT e.id, e.kind, e.amount_paise, e.text, e.business_date, e.created_at, e.transaction_id
    FROM supplier_entries e WHERE supplier_id = ? ORDER BY created_at DESC LIMIT 100`).all(id);
  // stock bought and paid on the spot under this supplier's name (not the payments above)
  const bought = db.prepare(`SELECT id, 'bought' AS kind, amount_paise, note AS text, business_date, created_at
    FROM transactions WHERE type = 'stock_purchase' AND ${ACTIVE} AND lower(supplier) = lower(?)
    AND id NOT IN (SELECT transaction_id FROM supplier_entries WHERE transaction_id IS NOT NULL)
    ORDER BY created_at DESC LIMIT 100`).all(s.name);
  const history = [...entries, ...bought].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 100);
  return { ...s, history };
}

/** Record an order sent, a bill on credit, or a payment to a supplier. */
export function addSupplierEntry(db, supplierId, input, today = istDate()) {
  if (!input.request_id || String(input.request_id).length < 8) throw new LedgerError('request_id_required', 'request_id is required', 'request_id');
  const dup = db.prepare('SELECT * FROM supplier_entries WHERE request_id = ?').get(input.request_id);
  if (dup) return { entry: dup, duplicate: true, supplier: getSupplier(db, supplierId) };
  const s = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(supplierId);
  if (!s) throw new LedgerError('unknown_supplier', 'Supplier not found', 'supplier_id');
  const kind = input.kind;
  if (!['order', 'bill', 'paid'].includes(kind)) throw new LedgerError('invalid_kind', 'Unknown supplier entry', 'kind');
  let amount_paise = null;
  const text = input.text ? String(input.text).slice(0, 2000) : null;
  if (kind === 'order') {
    if (!text) throw new LedgerError('empty_order', 'The order list is empty', 'text');
  } else {
    amount_paise = toPaise(input);
    if (!Number.isInteger(amount_paise) || amount_paise <= 0) throw new LedgerError('invalid_amount', 'Amount must be more than ₹0', 'amount');
    if (amount_paise > MAX_PAISE) throw new LedgerError('amount_too_large', 'Amount is above ₹1 crore — please check', 'amount');
  }
  // the cash row and the supplier entry land together or not at all
  return tx(db, () => {
  let transaction_id = null;
  if (kind === 'paid') {
    // the cash leaves the shop: count it with the rest of the stock spending
    const r = createTransaction(db, {
      request_id: `${input.request_id}-pay`, type: 'stock_purchase', amount_paise, supplier: s.name,
      payment_mode: input.payment_mode, note: 'Paid to supplier', source: 'manual',
    }, { today });
    transaction_id = r.transaction.id;
  }
  const id = newId('spe');
  db.prepare(`INSERT INTO supplier_entries (id,request_id,supplier_id,kind,amount_paise,text,transaction_id,business_date,created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(id, input.request_id, s.id, kind, amount_paise, text, transaction_id, today, nowIso());
  return { entry: db.prepare('SELECT * FROM supplier_entries WHERE id = ?').get(id), supplier: getSupplier(db, s.id) };
  });
}

/** Take back a supplier entry; a payment also reverses its cash row. */
export function removeSupplierEntry(db, supplierId, entryId, { request_id } = {}) {
  const e = db.prepare('SELECT * FROM supplier_entries WHERE id = ? AND supplier_id = ?').get(entryId, supplierId);
  if (!e) throw new LedgerError('not_found', 'Entry not found');
  return tx(db, () => {
    if (e.transaction_id) {
      const t = db.prepare('SELECT reversed_by_id FROM transactions WHERE id = ?').get(e.transaction_id);
      if (t && !t.reversed_by_id) reverseTransaction(db, e.transaction_id, { request_id: request_id || newId('rq'), reason: 'Supplier payment removed' });
    }
    db.prepare('DELETE FROM supplier_entries WHERE id = ?').run(e.id);
    return getSupplier(db, supplierId);
  });
}

/** Edit a supplier's name and number. */
export function updateSupplier(db, id, { name, phone }) {
  const s = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
  if (!s) throw new LedgerError('unknown_supplier', 'Supplier not found', 'supplier_id');
  const clean = String(name ?? s.name).trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 60) throw new LedgerError('invalid_name', 'Supplier name must be 2–60 characters', 'name');
  if (db.prepare('SELECT 1 FROM suppliers WHERE lower(name) = lower(?) AND id != ?').get(clean, id)) {
    throw new LedgerError('duplicate_name', 'Another supplier already has this name', 'name');
  }
  const p = phone === undefined ? s.phone : phone ? cleanPhone(phone) : '';
  return tx(db, () => {
    db.prepare('UPDATE suppliers SET name=?, phone=? WHERE id=?').run(titleCase(clean), p, id);
    // purchases are linked by name, so carry them over to keep this supplier's history whole
    db.prepare('UPDATE transactions SET supplier=? WHERE type = ? AND lower(supplier) = lower(?)').run(titleCase(clean), 'stock_purchase', s.name);
    return getSupplier(db, id);
  });
}

/** Remove a supplier and its order/bill notes. Cash already paid stays in the books. */
export function deleteSupplier(db, id) {
  const s = db.prepare(`SELECT s.id, ${OWED} AS owed_paise FROM suppliers s WHERE id = ?`).get(id);
  if (s && s.owed_paise !== 0) throw new LedgerError('balance_open', 'Settle the balance before removing', 'supplier_id');
  return tx(db, () => {
    db.prepare('DELETE FROM supplier_entries WHERE supplier_id = ?').run(id);
    if (!db.prepare('DELETE FROM suppliers WHERE id = ?').run(id).changes) throw new LedgerError('unknown_supplier', 'Supplier not found', 'supplier_id');
    return { ok: true };
  });
}

/** Add a supplier, or update the number of one with the same name. */
export function saveSupplier(db, { name, phone }) {
  const clean = String(name || '').trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 60) throw new LedgerError('invalid_name', 'Supplier name must be 2–60 characters', 'name');
  const p = phone ? cleanPhone(phone) : '';
  const ex = db.prepare('SELECT id FROM suppliers WHERE lower(name)=lower(?)').get(clean);
  if (ex) { if (p) db.prepare('UPDATE suppliers SET phone=? WHERE id=?').run(p, ex.id); }
  else db.prepare('INSERT INTO suppliers (id,name,phone,created_at) VALUES (?,?,?,?)').run(newId('sup'), titleCase(clean), p, nowIso());
  return db.prepare('SELECT * FROM suppliers WHERE lower(name)=lower(?)').get(clean);
}

function titleCase(s) {
  return s.replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export function customerHistory(db, customerId) {
  return withItems(db, db.prepare(`SELECT * FROM transactions WHERE customer_id = ? ORDER BY business_date DESC, created_at DESC`)
    .all(customerId));
}

// ---------------------------------------------------------------- products

export function listProducts(db) {
  const prices = learnedPrices(db);
  const unknown = uncountedIds(db);
  return db.prepare('SELECT * FROM products ORDER BY name').all().map((p) => ({ ...hydrateProduct(p), price: prices.get(p.id) ?? null, uncounted: unknown.has(p.id) }));
}

// Stock whose number cannot be trusted until it is counted: an item at zero that never came in
// or was counted, or one that sold more than was on the shelf (stock stops at zero, so the
// "0 bacha" is a guess) with no count since.
function uncountedIds(db) {
  return new Set(db.prepare(`SELECT p.id FROM products p WHERE
      (p.quantity = 0 AND NOT EXISTS (SELECT 1 FROM inventory_events e WHERE e.product_id = p.id AND e.kind IN ('set','add')))
      OR EXISTS (SELECT 1 FROM inventory_events r WHERE r.product_id = p.id AND r.kind = 'remove' AND r.previous_qty < r.quantity
        AND NOT EXISTS (SELECT 1 FROM inventory_events s WHERE s.product_id = p.id AND s.kind = 'set' AND s.created_at >= r.created_at))`).all().map((r) => r.id));
}

// Price per unit, from the recent sales that name the item with a quantity and an amount
// (or a one-piece item sold for an amount: "Maggi 14"). Learned, never typed in:
// after one "Maggi 14", "do Maggi" is ₹28 without asking.
const PER_PIECE = "('piece','packet','bottle','dabba')";
export function learnedPrices(db) {
  const rows = db.prepare(`
    SELECT product_id, unit_paise, created_at FROM (
      SELECT t.product_id, CAST(t.amount_paise AS REAL) / COALESCE(t.quantity, 1) AS unit_paise, t.created_at
        FROM transactions t JOIN products p ON p.id = t.product_id
       WHERE t.type IN ('cash_sale','credit_sale') AND t.reversed_by_id IS NULL
         AND (t.quantity > 0 OR (t.quantity IS NULL AND p.unit IN ${PER_PIECE} AND t.amount_paise > 100))
         AND NOT EXISTS (SELECT 1 FROM transaction_items i WHERE i.transaction_id = t.id)
      UNION ALL
      SELECT i.product_id, COALESCE(i.rate_paise, CAST(i.amount_paise AS REAL) / COALESCE(i.quantity, 1)), t.created_at
        FROM transaction_items i JOIN transactions t ON t.id = i.transaction_id JOIN products p ON p.id = i.product_id
       WHERE t.type IN ('cash_sale','credit_sale') AND t.reversed_by_id IS NULL
         -- with no count, "Maggi 14" is one piece at ₹14, but "1 sabun" saved as ₹1 is a count read
         -- as money: ₹1 with no count teaches nothing
         AND (i.rate_paise IS NOT NULL OR (i.amount_paise IS NOT NULL AND (i.quantity > 0 OR (i.quantity IS NULL AND p.unit IN ${PER_PIECE} AND i.amount_paise > 100))))
    ) ORDER BY created_at DESC`).all();
  // the middle of the last five, so one misheard sale ("1 sabun" read as ₹1) does not set the price
  const recent = new Map();
  for (const r of rows) {
    if (!(r.unit_paise > 0)) continue;
    const list = recent.get(r.product_id) || [];
    if (list.length < 5) recent.set(r.product_id, [...list, r.unit_paise]);
  }
  const out = new Map();
  for (const [id, list] of recent) {
    const s = [...list].sort((a, b) => a - b);
    out.set(id, Math.round(s[Math.floor(s.length / 2)]) / 100);
  }
  return out;
}

/**
 * The usual size of an entry of this kind (median of the last 200, rupees), or null with fewer
 * than `min` to go on. Expenses are compared within their category (rent is not tea).
 */
export function typicalAmount(db, type, category = null, min = 8, customerId = null) {
  const rows = db.prepare(`SELECT amount_paise FROM transactions
     WHERE type = ? AND reversed_by_id IS NULL AND amount_paise > 0 AND (? IS NULL OR category = ?)
       AND (? IS NULL OR customer_id = ?)
     ORDER BY created_at DESC LIMIT 200`).all(type, category, category, customerId, customerId).map((r) => r.amount_paise).sort((a, b) => a - b);
  if (rows.length < min) return null;
  return rows[Math.floor(rows.length / 2)] / 100;
}

/** Cash, unless most recent sales were UPI: the guess used when a sale says nothing about paying. */
export function usualPayMode(db) {
  const r = db.prepare(`SELECT SUM(payment_mode='upi') AS upi, COUNT(*) AS n FROM (
    SELECT payment_mode FROM transactions WHERE type='cash_sale' AND reversed_by_id IS NULL ORDER BY created_at DESC LIMIT 40)`).get();
  return r.n >= 5 && r.upi / r.n >= 0.6 ? 'upi' : 'cash';
}

function hydrateProduct(p) {
  return { ...p, aliases: parseJson(p.aliases, []), is_sample: !!p.is_sample, is_low: p.quantity <= p.low_threshold };
}

export function lowStock(db) {
  return listProducts(db).filter((p) => p.is_low).sort((a, b) => a.quantity / (a.low_threshold || 1) - b.quantity / (b.low_threshold || 1));
}

export function createProduct(db, { name, unit = 'piece', quantity = 0, low_threshold = 0, aliases = [] }) {
  const clean = String(name || '').trim();
  if (clean.length < 2) throw new LedgerError('invalid_name', 'Product name is required', 'name');
  const id = newId('prd');
  const now = nowIso();
  db.prepare('INSERT INTO products (id,name,aliases,unit,quantity,low_threshold,is_sample,created_at,updated_at) VALUES (?,?,?,?,?,?,0,?,?)')
    .run(id, titleCase(clean), JSON.stringify(aliases), unit, Number(quantity) || 0, Number(low_threshold) || 0, now, now);
  return hydrateProduct(db.prepare('SELECT * FROM products WHERE id=?').get(id));
}

/**
 * Stock update. kind: 'set' (count on shelf), 'add' (arrived), 'remove'.
 * Idempotent on request_id.
 */
export function adjustStock(db, { request_id, product_id, new_product_name, unit, kind, quantity, low_threshold, note, transaction_id }) {
  if (!['set', 'add', 'remove'].includes(kind)) throw new LedgerError('invalid_kind', 'Unknown stock update', 'kind');
  const q = Number(quantity);
  if (!Number.isFinite(q) || q < 0 || q > 1_000_000) throw new LedgerError('invalid_quantity', 'Quantity looks wrong', 'quantity');
  return tx(db, () => {
    if (request_id) {
      const ex = db.prepare('SELECT * FROM inventory_events WHERE request_id=?').get(request_id);
      if (ex) return { event: ex, product: hydrateProduct(db.prepare('SELECT * FROM products WHERE id=?').get(ex.product_id)), duplicate: true };
    }
    let pid = product_id;
    if (!pid && new_product_name) pid = createProduct(db, { name: new_product_name, unit: unit || 'piece', low_threshold: low_threshold ?? 0 }).id;
    const p = db.prepare('SELECT * FROM products WHERE id=?').get(pid);
    if (!p) throw new LedgerError('unknown_product', 'Product not found', 'product_id');
    const next = kind === 'set' ? q : kind === 'add' ? p.quantity + q : Math.max(0, p.quantity - q);
    const ev = { id: newId('inv'), created_at: nowIso() };
    db.prepare(`INSERT INTO inventory_events (id,request_id,product_id,kind,quantity,previous_qty,transaction_id,note,is_sample,created_at)
      VALUES (?,?,?,?,?,?,?,?,0,?)`).run(ev.id, request_id || null, pid, kind, q, p.quantity, transaction_id || null, note || null, ev.created_at);
    db.prepare('UPDATE products SET quantity=?, low_threshold=COALESCE(?,low_threshold), updated_at=? WHERE id=?')
      .run(next, low_threshold ?? null, ev.created_at, pid);
    return { event: db.prepare('SELECT * FROM inventory_events WHERE id=?').get(ev.id), product: hydrateProduct(db.prepare('SELECT * FROM products WHERE id=?').get(pid)), duplicate: false };
  });
}

// ---------------------------------------------------------------- transactions

function hydrateTxn(t, items = []) {
  return t && {
    ...t, is_sample: !!t.is_sample, amount: t.amount_paise / 100,
    items: items.map((i) => ({ ...i, rate: i.rate_paise == null ? null : i.rate_paise / 100, amount: i.amount_paise == null ? null : i.amount_paise / 100 })),
  };
}

const ITEM_SQL = `SELECT i.*, p.name AS product_name FROM transaction_items i LEFT JOIN products p ON p.id = i.product_id`;

/** Attach bill lines to a list of entry rows with one query. */
function withItems(db, rows) {
  if (!rows.length) return [];
  const items = db.prepare(`${ITEM_SQL} WHERE i.transaction_id IN (SELECT value FROM json_each(?)) ORDER BY i.position`)
    .all(JSON.stringify(rows.map((r) => r.id)));
  const by = new Map();
  for (const i of items) (by.get(i.transaction_id) || by.set(i.transaction_id, []).get(i.transaction_id)).push(i);
  return rows.map((r) => hydrateTxn(r, by.get(r.id) || []));
}

export function getTransaction(db, id) {
  const t = db.prepare('SELECT * FROM transactions WHERE id=?').get(id);
  return t ? withItems(db, [t])[0] : null;
}

/** Validate a proposal in application code. Returns normalised fields or throws. */
export function validateEntry(db, input, today = istDate()) {
  const type = input.type;
  if (!ENTRY_TYPES.includes(type)) throw new LedgerError('invalid_type', 'Unknown transaction type', 'type');
  const fromLines = (input.amount == null || input.amount === '') && input.amount_paise == null && Array.isArray(input.items) && input.items.length > 0;
  let amount_paise = fromLines ? null : toPaise(input);
  if (!fromLines && (!Number.isInteger(amount_paise) || amount_paise <= 0)) throw new LedgerError('invalid_amount', 'Amount must be more than ₹0', 'amount');
  if (amount_paise > MAX_PAISE) throw new LedgerError('amount_too_large', 'Amount is above ₹1 crore — please check', 'amount');

  const business_date = input.business_date || today;
  if (!isYmd(business_date)) throw new LedgerError('invalid_date', 'Date is not valid', 'business_date');
  if (business_date > today) throw new LedgerError('future_date', 'Cannot record a future date', 'business_date');
  if (business_date < addDays(today, -366)) throw new LedgerError('old_date', 'Date is more than a year old', 'business_date');

  let customer_id = input.customer_id || null;
  if (NEEDS_CUSTOMER.has(type)) {
    if (!customer_id && !input.new_customer_name) throw new LedgerError('customer_required', 'Which customer?', 'customer_id');
    // a removed customer is off the khata: money put on them would never be seen again
    if (customer_id && !db.prepare('SELECT 1 FROM customers WHERE id=? AND removed_at IS NULL').get(customer_id)) {
      throw new LedgerError('unknown_customer', 'Customer not found', 'customer_id');
    }
  } else if (type !== 'cash_sale') {
    customer_id = null; // expenses / purchases are not tied to customers
  }
  if (input.product_id && !db.prepare('SELECT 1 FROM products WHERE id=?').get(input.product_id)) {
    throw new LedgerError('unknown_product', 'Product not found', 'product_id');
  }
  const quantity = input.quantity == null || input.quantity === '' ? null : Number(input.quantity);
  if (quantity != null && (!Number.isFinite(quantity) || quantity <= 0)) throw new LedgerError('invalid_quantity', 'Quantity looks wrong', 'quantity');

  let category = input.category || null;
  if (type === 'expense') category = EXPENSE_CATEGORIES.includes(category) ? category : 'other';
  if (type === 'stock_purchase') category = 'stock';

  const payment_mode = type === 'credit_sale' ? 'credit' : (['cash', 'upi'].includes(input.payment_mode) ? input.payment_mode : 'cash');
  const source = ['voice', 'typed', 'demo', 'manual'].includes(input.source) ? input.source : 'manual';

  // Pay-by date: only udhaar has one; it can't be before the sale or more than a year out.
  let due_date = null;
  if (type === 'credit_sale' && input.due_date) {
    if (!isYmd(input.due_date) || input.due_date < business_date || input.due_date > addDays(business_date, 366)) {
      throw new LedgerError('invalid_due_date', 'Pay-by date looks wrong', 'due_date');
    }
    due_date = input.due_date;
  }
  const supplier = ['stock_purchase', 'expense'].includes(type) && input.supplier ? clip(input.supplier, 80) : null;

  return {
    type, amount_paise, business_date, customer_id, new_customer_name: input.new_customer_name || null,
    product_id: input.product_id || null, quantity, unit: input.unit || null, category, payment_mode,
    note: input.note ? String(input.note).slice(0, 300) : null,
    transcript: input.transcript ? String(input.transcript).slice(0, 1000) : null, source,
    rate_paise: null, items: [], supplier, due_date,
    device: input.device ? clip(input.device, 40) : null,
    language: ['hi', 'hinglish', 'en', 'ta'].includes(input.language) ? input.language : null,
    confidence: ['sure', 'check'].includes(input.confidence) ? input.confidence : null,
  };
}

const clip = (s, n) => String(s).trim().replace(/\s+/g, ' ').slice(0, n) || null;
const ITEM_TYPES = new Set(['cash_sale', 'credit_sale', 'stock_purchase']);

/**
 * Work out the bill lines and the total. A line may give its amount, or a rate and a
 * quantity (the amount is then rate × quantity). With no total, the lines add up to it;
 * with both, they must agree. One-item entries keep product/quantity on the entry too.
 * Mutates and returns the validated entry.
 */
function priceEntry(db, v, input) {
  const raw = Array.isArray(input.items) ? input.items.slice(0, 30) : [];
  const rateOf = (x) => (x == null || x === '' ? null : Math.round(Number(x) * 100));
  const lines = [];
  if (ITEM_TYPES.has(v.type)) {
    const src = raw.length ? raw : (v.product_id || v.quantity) ? [{ product_id: v.product_id, quantity: v.quantity, unit: v.unit, rate: input.rate }] : [];
    for (const it of src) {
      const product = it.product_id ? db.prepare('SELECT * FROM products WHERE id=?').get(it.product_id) : null;
      if (it.product_id && !product) throw new LedgerError('unknown_product', 'Product not found', 'items');
      const name = clip(it.name || product?.name || '', 60);
      if (!name) throw new LedgerError('item_name_required', 'Which item?', 'items');
      const quantity = it.quantity == null || it.quantity === '' ? null : Number(it.quantity);
      if (quantity != null && (!Number.isFinite(quantity) || quantity <= 0)) throw new LedgerError('invalid_quantity', 'Quantity looks wrong', 'items');
      let rate_paise = rateOf(it.rate);
      let amount_paise = it.amount_paise ?? rateOf(it.amount);
      if (rate_paise != null && (!Number.isInteger(rate_paise) || rate_paise <= 0)) throw new LedgerError('invalid_rate', 'Rate looks wrong', 'items');
      if (amount_paise != null && (!Number.isInteger(amount_paise) || amount_paise <= 0)) throw new LedgerError('invalid_amount', 'Item amount looks wrong', 'items');
      if (amount_paise == null && rate_paise != null && quantity) amount_paise = Math.round(rate_paise * quantity);
      if (rate_paise == null && amount_paise != null && quantity) rate_paise = Math.round(amount_paise / quantity);
      lines.push({ product_id: product?.id || null, name, quantity, unit: it.unit || product?.unit || null, rate_paise, amount_paise });
    }
  }
  const sum = lines.every((l) => l.amount_paise != null) && lines.length ? lines.reduce((a, l) => a + l.amount_paise, 0) : null;
  if (!Number.isInteger(v.amount_paise)) {
    if (sum == null) throw new LedgerError('invalid_amount', 'Amount must be more than ₹0', 'amount');
    v.amount_paise = sum;
  } else if (sum != null && lines.length > 1 && sum !== v.amount_paise) {
    throw new LedgerError('items_mismatch', `Items add up to ₹${sum / 100}, not ₹${v.amount_paise / 100}`, 'items');
  }
  if (lines.length === 1) {
    const l = lines[0];
    if (l.amount_paise == null) l.amount_paise = v.amount_paise;
    if (l.rate_paise == null && l.quantity) l.rate_paise = Math.round(v.amount_paise / l.quantity);
    v.rate_paise = l.rate_paise;
    v.product_id = l.product_id; v.quantity = l.quantity; v.unit = l.unit;
  } else if (lines.length > 1) {
    v.product_id = null; v.quantity = null; v.unit = null;
  }
  v.items = lines;
  return v;
}

function insertItems(db, txnId, items) {
  const ins = db.prepare(`INSERT INTO transaction_items (id,transaction_id,position,product_id,name,quantity,unit,rate_paise,amount_paise)
    VALUES (?,?,?,?,?,?,?,?,?)`);
  items.forEach((l, i) => ins.run(newId('itm'), txnId, i, l.product_id, l.name, l.quantity, l.unit, l.rate_paise, l.amount_paise));
}

const nextBillNo = (db) => db.prepare('SELECT COALESCE(MAX(bill_no),0)+1 AS n FROM transactions').get().n;

const INSERT_TXN = `INSERT INTO transactions
  (id,request_id,type,amount_paise,customer_id,product_id,quantity,unit,category,payment_mode,note,transcript,source,business_date,
   correction_of_id,reason,bill_no,rate_paise,supplier,due_date,device,language,confidence,is_sample,created_at,updated_at)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`;

function insertEntry(db, id, request_id, v, customer_id, { correction_of_id = null, reason = null, bill_no }) {
  const now = nowIso();
  db.prepare(INSERT_TXN).run(
    id, request_id, v.type, v.amount_paise, customer_id, v.product_id, v.quantity, v.unit, v.category, v.payment_mode,
    v.note, v.transcript, v.source, v.business_date, correction_of_id, reason, bill_no, v.rate_paise, v.supplier, v.due_date,
    v.device, v.language, v.confidence, now, now,
  );
  insertItems(db, id, v.items);
}

/**
 * Save one confirmed entry. Idempotent: the same request_id always returns the
 * first saved row, so a retried "Confirm" never creates a second entry.
 */
export function createTransaction(db, input, { today } = {}) {
  if (!input.request_id || String(input.request_id).length < 8) {
    throw new LedgerError('request_id_required', 'request_id is required for safe retries', 'request_id');
  }
  const existing = db.prepare('SELECT * FROM transactions WHERE request_id=?').get(input.request_id);
  if (existing) return { transaction: getTransaction(db, existing.id), duplicate: true, ...balanceFor(db, existing.customer_id) };

  const v = priceEntry(db, validateEntry(db, input, today), input);
  if (v.amount_paise > MAX_PAISE) throw new LedgerError('amount_too_large', 'Amount is above ₹1 crore — please check', 'amount');
  return tx(db, () => {
    const customer_id = entryCustomer(db, v, input.confirmedAdvance);
    const id = newId('txn');
    insertEntry(db, id, input.request_id, v, customer_id, { bill_no: nextBillNo(db) });
    if (customer_id && input.heard_name) learnAlias(db, customer_id, input.heard_name);
    const { stocks, skipped } = applyStock(db, v, id);
    return {
      transaction: getTransaction(db, id), duplicate: false, ...balanceFor(db, customer_id),
      ...(stocks.length ? { stock: stocks[0], stocks } : {}),
      ...(skipped.length ? { stock_skipped: skipped } : {}),
    };
  });
}

// How much of the product's own unit an entry moves; null when the units do not convert
// ("2 packet" of something counted in kg is not guessed at).
function stockQty(product, quantity, unit) {
  if (!quantity) return null;
  const u = unit || product.unit;
  if (u === product.unit) return quantity;
  if (u === 'g' && product.unit === 'kg') return quantity / 1000;
  if (u === 'dozen' && product.unit === 'piece') return quantity * 12;
  return null;
}

/**
 * Stock follows the book: a purchase adds to it, a sale with an item and a quantity
 * ("2 kg cheeni 90 ka") takes it out. Returns the product after the change, if any.
 */
function applyStock(db, v, txnId) {
  const out = []; const skipped = [];
  const lines = v.items?.length ? v.items : v.product_id ? [{ product_id: v.product_id, quantity: v.quantity, unit: v.unit }] : [];
  for (const l of lines) {
    if (!l.product_id || !l.quantity) continue;
    const p = db.prepare('SELECT * FROM products WHERE id=?').get(l.product_id);
    const q = p && stockQty(p, l.quantity, l.unit);
    if (!q) { if (p) skipped.push({ product_id: p.id, name: p.name, unit: l.unit || p.unit, stock_unit: p.unit }); continue; }
    if (v.type === 'stock_purchase') adjustStockInner(db, p.id, 'add', q, txnId);
    else if (v.type === 'cash_sale' || v.type === 'credit_sale') adjustStockInner(db, p.id, 'remove', q, txnId);
    else continue;
    out.push(hydrateProduct(db.prepare('SELECT * FROM products WHERE id=?').get(p.id)));
  }
  return { stocks: out, skipped };
}

/** Undo whatever an entry did to stock, using the recorded events (a sale can't put back more than it took). */
function undoStock(db, origId, reversalId) {
  const evs = db.prepare('SELECT * FROM inventory_events WHERE transaction_id=?').all(origId);
  for (const e of evs) {
    if (e.kind === 'add') adjustStockInner(db, e.product_id, 'remove', e.quantity, reversalId);
    else if (e.kind === 'remove') adjustStockInner(db, e.product_id, 'add', Math.min(e.quantity, e.previous_qty), reversalId);
  }
}

function adjustStockInner(db, productId, kind, q, transactionId) {
  const p = db.prepare('SELECT * FROM products WHERE id=?').get(productId);
  const next = kind === 'add' ? p.quantity + q : Math.max(0, p.quantity - q);
  const now = nowIso();
  db.prepare(`INSERT INTO inventory_events (id,product_id,kind,quantity,previous_qty,transaction_id,is_sample,created_at)
    VALUES (?,?,?,?,?,?,0,?)`).run(newId('inv'), productId, kind, q, p.quantity, transactionId, now);
  db.prepare('UPDATE products SET quantity=?, updated_at=? WHERE id=?').run(next, now, productId);
}

function balanceFor(db, customerId) {
  if (!customerId) return {};
  return { customer: getCustomer(db, customerId) };
}

/** Reverse an entry. Adds a 'reversal' audit row; never deletes. Idempotent. */
export function reverseTransaction(db, id, { request_id, reason } = {}) {
  if (!request_id) throw new LedgerError('request_id_required', 'request_id is required', 'request_id');
  const dup = db.prepare('SELECT * FROM transactions WHERE request_id=?').get(request_id);
  if (dup) return { reversal: getTransaction(db, dup.id), original: getTransaction(db, dup.reverses_id), duplicate: true };
  return tx(db, () => {
    const orig = db.prepare('SELECT * FROM transactions WHERE id=?').get(id);
    if (!orig) throw new LedgerError('not_found', 'Entry not found');
    if (orig.type === 'reversal') throw new LedgerError('cannot_reverse_reversal', 'A reversal cannot itself be reversed');
    if (orig.reversed_by_id) throw new LedgerError('already_reversed', 'This entry is already reversed');
    const rid = newId('txn');
    const now = nowIso();
    db.prepare(`INSERT INTO transactions
      (id,request_id,type,amount_paise,customer_id,product_id,quantity,unit,category,payment_mode,note,source,business_date,reverses_id,reason,is_sample,created_at,updated_at)
      VALUES (?,?,'reversal',?,?,?,?,?,?,?,?,'manual',?,?,?,0,?,?)`).run(
      rid, request_id, orig.amount_paise, orig.customer_id, orig.product_id, orig.quantity, orig.unit, orig.category,
      orig.payment_mode, `Reversal of ${orig.type}`, istDate(), orig.id, reason ? String(reason).slice(0, 200) : null, now, now,
    );
    db.prepare('UPDATE transactions SET reversed_by_id=?, updated_at=? WHERE id=?').run(rid, now, orig.id);
    undoStock(db, orig.id, rid);
    return { reversal: getTransaction(db, rid), original: getTransaction(db, orig.id), duplicate: false, ...balanceFor(db, orig.customer_id) };
  });
}

/**
 * Correct an entry: reverse the original and save a new entry that points back
 * to it via correction_of_id. History is never silently overwritten.
 */
export function correctTransaction(db, id, changes, { request_id, reason, confirmedAdvance } = {}) {
  if (!request_id) throw new LedgerError('request_id_required', 'request_id is required', 'request_id');
  const dup = db.prepare('SELECT * FROM transactions WHERE request_id=?').get(request_id);
  if (dup) return { transaction: getTransaction(db, dup.id), duplicate: true, ...balanceFor(db, dup.customer_id) };
  const orig = db.prepare('SELECT * FROM transactions WHERE id=?').get(id);
  if (!orig) throw new LedgerError('not_found', 'Entry not found');
  if (orig.type === 'reversal' || orig.reversed_by_id) throw new LedgerError('already_reversed', 'This entry was already reversed');
  const origItems = getTransaction(db, orig.id).items;
  const merged = {
    type: orig.type, amount_paise: orig.amount_paise, customer_id: orig.customer_id, product_id: orig.product_id,
    quantity: orig.quantity, unit: orig.unit, category: orig.category, payment_mode: orig.payment_mode,
    note: orig.note, transcript: orig.transcript, source: orig.source, business_date: orig.business_date,
    supplier: orig.supplier, due_date: orig.due_date, device: orig.device, language: orig.language, confidence: orig.confidence,
    rate: orig.rate_paise == null ? undefined : orig.rate_paise / 100,
    // one line with no product ("Bournvita", not in the list yet) keeps its name through the change
    items: origItems.length > 1 || (origItems.length === 1 && !orig.product_id) ? origItems.map((i) => ({ product_id: i.product_id, name: i.name, quantity: i.quantity, unit: i.unit, rate: i.rate, amount: i.amount })) : undefined,
    ...changes,
  };
  if (changes.amount != null) {
    delete merged.amount_paise;
    // A new total: keep what was bought, drop old prices that no longer add up.
    if (!changes.items && merged.items) merged.items = merged.items.map((i) => ({ ...i, rate: null, amount: null }));
    if (!changes.items && changes.rate == null) merged.rate = undefined;
  }
  if ((changes.quantity != null || changes.product_id !== undefined) && changes.rate == null) merged.rate = undefined;
  if (merged.type !== 'credit_sale') merged.due_date = null;
  const v = priceEntry(db, validateEntry(db, merged), merged);
  return tx(db, () => {
    reverseInner(db, orig, `${request_id}:rev`, reason || 'Correction');
    const nid = newId('txn');
    const customer_id = entryCustomer(db, v, confirmedAdvance);
    insertEntry(db, nid, request_id, v, customer_id, { correction_of_id: orig.id, reason: reason || null, bill_no: orig.bill_no ?? nextBillNo(db) });
    applyStock(db, v, nid);
    return { transaction: getTransaction(db, nid), original: getTransaction(db, orig.id), duplicate: false, ...balanceFor(db, customer_id) };
  });
}

function reverseInner(db, orig, request_id, reason) {
  const rid = newId('txn');
  const now = nowIso();
  db.prepare(`INSERT INTO transactions
    (id,request_id,type,amount_paise,customer_id,product_id,quantity,unit,category,payment_mode,note,source,business_date,reverses_id,reason,is_sample,created_at,updated_at)
    VALUES (?,?,'reversal',?,?,?,?,?,?,?,?,'manual',?,?,?,0,?,?)`).run(
    rid, request_id, orig.amount_paise, orig.customer_id, orig.product_id, orig.quantity, orig.unit, orig.category,
    orig.payment_mode, `Reversal of ${orig.type}`, istDate(), orig.id, reason, now, now,
  );
  db.prepare('UPDATE transactions SET reversed_by_id=?, updated_at=? WHERE id=?').run(rid, now, orig.id);
  undoStock(db, orig.id, rid);
}

export function listTransactions(db, { limit = 100, date, from, to, customer_id, include_sample = true } = {}) {
  const where = [];
  const args = [];
  if (date) { where.push('t.business_date = ?'); args.push(date); }
  if (from) { where.push('t.business_date >= ?'); args.push(from); }
  if (to) { where.push('t.business_date <= ?'); args.push(to); }
  if (customer_id) { where.push('t.customer_id = ?'); args.push(customer_id); }
  if (!include_sample) where.push('t.is_sample = 0');
  const sql = `SELECT t.*, c.name AS customer_name, p.name AS product_name FROM transactions t
    LEFT JOIN customers c ON c.id = t.customer_id LEFT JOIN products p ON p.id = t.product_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY t.business_date DESC, t.created_at DESC LIMIT ?`;
  return withItems(db, db.prepare(sql).all(...args, Math.max(1, Math.min(Number(limit) || 100, 20000))));
}

// ---------------------------------------------------------------- day close

/** Save the cash count that closes a day. Closing again the same day replaces it. */
export function saveDayClose(db, { business_date, opening_paise, expected_paise, counted_paise, upi_paise }, today = istDate()) {
  const d = business_date || today;
  if (!isYmd(d) || d > today) throw new LedgerError('invalid_date', 'Date looks wrong', 'business_date');
  const n = (v) => (v == null ? null : Number.isInteger(v) && Math.abs(v) <= MAX_PAISE ? v : NaN);
  const row = { opening: n(opening_paise), expected: n(expected_paise), counted: n(counted_paise), upi: n(upi_paise) };
  if (Object.values(row).some(Number.isNaN) || row.expected == null || row.counted == null) {
    throw new LedgerError('invalid_amount', 'Cash count looks wrong', 'counted_paise');
  }
  db.prepare(`INSERT INTO day_closes (business_date, opening_paise, expected_paise, counted_paise, upi_paise, created_at)
    VALUES (?,?,?,?,?,?) ON CONFLICT(business_date) DO UPDATE SET opening_paise=excluded.opening_paise,
    expected_paise=excluded.expected_paise, counted_paise=excluded.counted_paise, upi_paise=excluded.upi_paise, created_at=excluded.created_at`)
    .run(d, row.opening, row.expected, row.counted, row.upi, nowIso());
  return db.prepare('SELECT * FROM day_closes WHERE business_date = ?').get(d);
}

/** The most recent day closes, newest first. */
export function listDayCloses(db, limit = 120) {
  return db.prepare('SELECT * FROM day_closes ORDER BY business_date DESC LIMIT ?').all(limit);
}

// ---------------------------------------------------------------- reports

/** Totals for an inclusive IST date range. All values in paise. */
export function summary(db, from, to = from) {
  const r = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN type='cash_sale' THEN amount_paise END),0) AS cash_sales,
      COALESCE(SUM(CASE WHEN type='credit_sale' THEN amount_paise END),0) AS credit_sales,
      COALESCE(SUM(CASE WHEN type='collection' THEN amount_paise END),0) AS collections,
      COALESCE(SUM(CASE WHEN type='expense' THEN amount_paise END),0) AS expenses,
      COALESCE(SUM(CASE WHEN type='stock_purchase' THEN amount_paise END),0) AS stock_purchases,
      COUNT(*) AS entries
    FROM transactions WHERE business_date BETWEEN ? AND ? AND ${ACTIVE}`).get(from, to);
  const total_sales = r.cash_sales + r.credit_sales;
  return {
    from, to,
    total_sales,
    cash_sales: r.cash_sales,
    credit_sales: r.credit_sales,
    collections: r.collections,
    cash_in: r.cash_sales + r.collections,
    expenses: r.expenses,
    stock_purchases: r.stock_purchases,
    cash_out: r.expenses + r.stock_purchases,
    entries: r.entries,
    outstanding: totalOutstanding(db),
  };
}

/** Credit taken and repayments made by one customer in an IST date range (paise). */
export function customerActivity(db, customerId, from, to) {
  const r = db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN type='credit_sale' THEN amount_paise END),0) AS credit,
      COALESCE(SUM(CASE WHEN type='collection' THEN amount_paise END),0) AS collections,
      COUNT(*) AS entries
    FROM transactions WHERE customer_id = ? AND business_date BETWEEN ? AND ? AND ${ACTIVE}`).get(customerId, from, to);
  return r;
}

/** Cash sales split by payment mode (cash vs UPI) for a date range (paise). */
export function cashSummary(db, from, to) {
  const r = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN type='cash_sale' THEN amount_paise END),0) AS cash_sales,
      COALESCE(SUM(CASE WHEN type='collection' THEN amount_paise END),0) AS collections,
      COALESCE(SUM(CASE WHEN type IN ('expense','stock_purchase') THEN amount_paise END),0) AS cash_out
    FROM transactions WHERE business_date BETWEEN ? AND ? AND payment_mode='cash' AND ${ACTIVE}`).get(from, to);
  return { ...r, cash_in: r.cash_sales + r.collections };
}

/** The day with the most sales (cash + udhaar) in a range, or null if nothing was sold. */
export function bestSalesDay(db, from, to) {
  return db.prepare(`SELECT business_date, SUM(amount_paise) AS total_sales FROM transactions
    WHERE type IN ('cash_sale','credit_sale') AND business_date BETWEEN ? AND ? AND ${ACTIVE}
    GROUP BY 1 ORDER BY 2 DESC, 1 DESC LIMIT 1`).get(from, to) || null;
}

export function salesByMode(db, from, to) {
  const rows = db.prepare(`SELECT payment_mode AS mode, COALESCE(SUM(amount_paise),0) AS amount_paise
    FROM transactions WHERE type='cash_sale' AND business_date BETWEEN ? AND ? AND ${ACTIVE} GROUP BY 1`).all(from, to);
  return Object.fromEntries(rows.map((r) => [r.mode || 'cash', r.amount_paise]));
}

export function totalOutstanding(db) {
  // per customer first: one customer's advance must not lower what the others owe
  const r = db.prepare(`SELECT COALESCE(SUM(b),0) AS o FROM (
      SELECT SUM(CASE WHEN type='credit_sale' THEN amount_paise WHEN type='collection' THEN -amount_paise END) AS b
      FROM transactions WHERE type IN ('credit_sale','collection') AND reversed_by_id IS NULL GROUP BY customer_id
    ) WHERE b > 0`).get();
  return r.o;
}

export function debtors(db) {
  return listCustomers(db).filter((c) => c.balance_paise > 0);
}

export function expensesByCategory(db, from, to) {
  return db.prepare(`SELECT COALESCE(category,'other') AS category, SUM(amount_paise) AS amount_paise, COUNT(*) AS n
    FROM transactions WHERE type IN ('expense','stock_purchase') AND business_date BETWEEN ? AND ? AND ${ACTIVE}
    GROUP BY 1 ORDER BY 2 DESC`).all(from, to);
}

export function dailySeries(db, from, to) {
  const rows = db.prepare(`SELECT business_date AS d,
      COALESCE(SUM(CASE WHEN type IN ('cash_sale','credit_sale') THEN amount_paise END),0) AS sales,
      COALESCE(SUM(CASE WHEN type IN ('expense','stock_purchase') THEN amount_paise END),0) AS spend
    FROM transactions WHERE business_date BETWEEN ? AND ? AND ${ACTIVE} GROUP BY 1`).all(from, to);
  const map = new Map(rows.map((r) => [r.d, r]));
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(map.get(d) || { d, sales: 0, spend: 0 });
  return out;
}
