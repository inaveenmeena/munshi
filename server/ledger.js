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
    GROUP BY c.id
    ORDER BY balance_paise DESC, c.name`).all();
  return rows.map(hydrateCustomer);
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

export function createCustomer(db, { name, aliases = [], note = null, phone = null }) {
  const clean = String(name || '').trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 60) throw new LedgerError('invalid_name', 'Customer name must be 2–60 characters', 'name');
  const id = newId('cus');
  db.prepare('INSERT INTO customers (id,name,aliases,note,phone,is_sample,created_at) VALUES (?,?,?,?,?,0,?)')
    .run(id, titleCase(clean), JSON.stringify(aliases), note, phone, nowIso());
  return getCustomer(db, id);
}

function titleCase(s) {
  return s.replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export function customerHistory(db, customerId) {
  return db.prepare(`SELECT * FROM transactions WHERE customer_id = ? ORDER BY business_date DESC, created_at DESC`)
    .all(customerId).map(hydrateTxn);
}

// ---------------------------------------------------------------- products

export function listProducts(db) {
  return db.prepare('SELECT * FROM products ORDER BY name').all().map(hydrateProduct);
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

function hydrateTxn(t) {
  return t && { ...t, is_sample: !!t.is_sample, amount: t.amount_paise / 100 };
}

export function getTransaction(db, id) {
  return hydrateTxn(db.prepare('SELECT * FROM transactions WHERE id=?').get(id));
}

/** Validate a proposal in application code. Returns normalised fields or throws. */
export function validateEntry(db, input, today = istDate()) {
  const type = input.type;
  if (!ENTRY_TYPES.includes(type)) throw new LedgerError('invalid_type', 'Unknown transaction type', 'type');
  const amount_paise = toPaise(input);
  if (!Number.isInteger(amount_paise) || amount_paise <= 0) throw new LedgerError('invalid_amount', 'Amount must be more than ₹0', 'amount');
  if (amount_paise > MAX_PAISE) throw new LedgerError('amount_too_large', 'Amount is above ₹1 crore — please check', 'amount');

  const business_date = input.business_date || today;
  if (!isYmd(business_date)) throw new LedgerError('invalid_date', 'Date is not valid', 'business_date');
  if (business_date > today) throw new LedgerError('future_date', 'Cannot record a future date', 'business_date');
  if (business_date < addDays(today, -366)) throw new LedgerError('old_date', 'Date is more than a year old', 'business_date');

  let customer_id = input.customer_id || null;
  if (NEEDS_CUSTOMER.has(type)) {
    if (!customer_id && !input.new_customer_name) throw new LedgerError('customer_required', 'Which customer?', 'customer_id');
    if (customer_id && !db.prepare('SELECT 1 FROM customers WHERE id=?').get(customer_id)) {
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

  return {
    type, amount_paise, business_date, customer_id, new_customer_name: input.new_customer_name || null,
    product_id: input.product_id || null, quantity, unit: input.unit || null, category, payment_mode,
    note: input.note ? String(input.note).slice(0, 300) : null,
    transcript: input.transcript ? String(input.transcript).slice(0, 1000) : null, source,
  };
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
  if (existing) return { transaction: hydrateTxn(existing), duplicate: true, ...balanceFor(db, existing.customer_id) };

  const v = validateEntry(db, input, today);
  return tx(db, () => {
    let customer_id = v.customer_id;
    if (!customer_id && v.new_customer_name && (NEEDS_CUSTOMER.has(v.type) || v.type === 'cash_sale')) {
      customer_id = createCustomer(db, { name: v.new_customer_name }).id;
    }
    const id = newId('txn');
    const now = nowIso();
    db.prepare(`INSERT INTO transactions
      (id,request_id,type,amount_paise,customer_id,product_id,quantity,unit,category,payment_mode,note,transcript,source,business_date,is_sample,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`).run(
      id, input.request_id, v.type, v.amount_paise, customer_id, v.product_id, v.quantity, v.unit, v.category,
      v.payment_mode, v.note, v.transcript, v.source, v.business_date, now, now,
    );
    if (v.type === 'stock_purchase' && v.product_id && v.quantity) {
      adjustStockInner(db, v.product_id, 'add', v.quantity, id);
    }
    return { transaction: getTransaction(db, id), duplicate: false, ...balanceFor(db, customer_id) };
  });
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
  if (dup) return { reversal: hydrateTxn(dup), original: getTransaction(db, dup.reverses_id), duplicate: true };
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
    if (orig.type === 'stock_purchase' && orig.product_id && orig.quantity) {
      adjustStockInner(db, orig.product_id, 'remove', orig.quantity, rid);
    }
    return { reversal: getTransaction(db, rid), original: getTransaction(db, orig.id), duplicate: false, ...balanceFor(db, orig.customer_id) };
  });
}

/**
 * Correct an entry: reverse the original and save a new entry that points back
 * to it via correction_of_id. History is never silently overwritten.
 */
export function correctTransaction(db, id, changes, { request_id, reason } = {}) {
  if (!request_id) throw new LedgerError('request_id_required', 'request_id is required', 'request_id');
  const dup = db.prepare('SELECT * FROM transactions WHERE request_id=?').get(request_id);
  if (dup) return { transaction: hydrateTxn(dup), duplicate: true, ...balanceFor(db, dup.customer_id) };
  const orig = db.prepare('SELECT * FROM transactions WHERE id=?').get(id);
  if (!orig) throw new LedgerError('not_found', 'Entry not found');
  if (orig.type === 'reversal' || orig.reversed_by_id) throw new LedgerError('already_reversed', 'This entry was already reversed');
  const merged = {
    type: orig.type, amount_paise: orig.amount_paise, customer_id: orig.customer_id, product_id: orig.product_id,
    quantity: orig.quantity, unit: orig.unit, category: orig.category, payment_mode: orig.payment_mode,
    note: orig.note, transcript: orig.transcript, source: orig.source, business_date: orig.business_date,
    ...changes,
  };
  if (changes.amount != null) delete merged.amount_paise;
  const v = validateEntry(db, merged);
  return tx(db, () => {
    reverseInner(db, orig, `${request_id}:rev`, reason || 'Correction');
    const nid = newId('txn');
    const now = nowIso();
    let customer_id = v.customer_id;
    if (!customer_id && v.new_customer_name) customer_id = createCustomer(db, { name: v.new_customer_name }).id;
    db.prepare(`INSERT INTO transactions
      (id,request_id,type,amount_paise,customer_id,product_id,quantity,unit,category,payment_mode,note,transcript,source,business_date,correction_of_id,reason,is_sample,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)`).run(
      nid, request_id, v.type, v.amount_paise, customer_id, v.product_id, v.quantity, v.unit, v.category, v.payment_mode,
      v.note, v.transcript, v.source, v.business_date, orig.id, reason || null, now, now,
    );
    if (v.type === 'stock_purchase' && v.product_id && v.quantity) adjustStockInner(db, v.product_id, 'add', v.quantity, nid);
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
  if (orig.type === 'stock_purchase' && orig.product_id && orig.quantity) adjustStockInner(db, orig.product_id, 'remove', orig.quantity, rid);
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
  return db.prepare(sql).all(...args, Math.min(Number(limit) || 100, 500)).map(hydrateTxn);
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
export function salesByMode(db, from, to) {
  const rows = db.prepare(`SELECT payment_mode AS mode, COALESCE(SUM(amount_paise),0) AS amount_paise
    FROM transactions WHERE type='cash_sale' AND business_date BETWEEN ? AND ? AND ${ACTIVE} GROUP BY 1`).all(from, to);
  return Object.fromEntries(rows.map((r) => [r.mode || 'cash', r.amount_paise]));
}

export function totalOutstanding(db) {
  const r = db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN type='credit_sale' THEN amount_paise WHEN type='collection' THEN -amount_paise END),0) AS o
    FROM transactions WHERE type IN ('credit_sale','collection') AND reversed_by_id IS NULL`).get();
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
