import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { istDate, addDays } from './time.js';

export const TXN_TYPES = ['cash_sale', 'credit_sale', 'collection', 'expense', 'stock_purchase', 'reversal'];

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS customers (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  aliases     TEXT NOT NULL DEFAULT '[]',   -- JSON array: other spellings, Devanagari name
  note        TEXT,                          -- e.g. "doodh wale" to tell two Sureshes apart
  phone       TEXT,
  is_sample   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  aliases        TEXT NOT NULL DEFAULT '[]',
  unit           TEXT NOT NULL DEFAULT 'piece',
  quantity       REAL NOT NULL DEFAULT 0,
  low_threshold  REAL NOT NULL DEFAULT 0,
  is_sample      INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

-- Immutable ledger. Rows are never edited in place except to stamp reversed_by_id.
CREATE TABLE IF NOT EXISTS transactions (
  id               TEXT PRIMARY KEY,
  request_id       TEXT UNIQUE,              -- idempotency key from the client
  type             TEXT NOT NULL CHECK (type IN ('cash_sale','credit_sale','collection','expense','stock_purchase','reversal')),
  amount_paise     INTEGER NOT NULL CHECK (amount_paise > 0),
  customer_id      TEXT REFERENCES customers(id),
  product_id       TEXT REFERENCES products(id),
  quantity         REAL,
  unit             TEXT,
  category         TEXT,
  payment_mode     TEXT,                     -- cash | credit | upi
  note             TEXT,
  transcript       TEXT,                     -- what the shopkeeper said, for audit
  source           TEXT NOT NULL DEFAULT 'manual', -- voice | typed | demo | manual | sample
  business_date    TEXT NOT NULL,            -- IST YYYY-MM-DD
  status           TEXT NOT NULL DEFAULT 'confirmed',
  reverses_id      TEXT REFERENCES transactions(id),
  reversed_by_id   TEXT REFERENCES transactions(id),
  correction_of_id TEXT REFERENCES transactions(id),
  reason           TEXT,
  is_sample        INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_txn_date ON transactions(business_date);
CREATE INDEX IF NOT EXISTS idx_txn_customer ON transactions(customer_id);

-- The cash count that closed each day, so every phone sees the same closed days.
CREATE TABLE IF NOT EXISTS day_closes (
  business_date   TEXT PRIMARY KEY,
  opening_paise   INTEGER,
  expected_paise  INTEGER NOT NULL,
  counted_paise   INTEGER NOT NULL,
  upi_paise       INTEGER,
  created_at      TEXT NOT NULL
);

-- People the shop orders stock from, with a WhatsApp number for the order list.
CREATE TABLE IF NOT EXISTS suppliers (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

-- What happened with a supplier: an order list sent, a bill taken on credit (the shop
-- owes it), or money paid against bills. A payment also writes a stock_purchase row
-- (transaction_id) so cash-out totals stay right. Owed = bills - payments.
CREATE TABLE IF NOT EXISTS supplier_entries (
  id              TEXT PRIMARY KEY,
  request_id      TEXT UNIQUE,
  supplier_id     TEXT NOT NULL REFERENCES suppliers(id),
  kind            TEXT NOT NULL CHECK (kind IN ('order','bill','paid')),
  amount_paise    INTEGER,
  text            TEXT,
  transaction_id  TEXT,
  business_date   TEXT NOT NULL,
  created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_supentry_supplier ON supplier_entries(supplier_id);

CREATE TABLE IF NOT EXISTS inventory_events (
  id              TEXT PRIMARY KEY,
  request_id      TEXT UNIQUE,
  product_id      TEXT NOT NULL REFERENCES products(id),
  kind            TEXT NOT NULL CHECK (kind IN ('set','add','remove')),
  quantity        REAL NOT NULL,
  previous_qty    REAL,
  transaction_id  TEXT REFERENCES transactions(id),
  note            TEXT,
  is_sample       INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL
);

-- The lines of a bill: "2 kg cheeni ₹90, 1 packet chai patti ₹60". Written once with
-- their entry and never changed; a correction writes a new entry with new lines.
CREATE TABLE IF NOT EXISTS transaction_items (
  id              TEXT PRIMARY KEY,
  transaction_id  TEXT NOT NULL REFERENCES transactions(id),
  position        INTEGER NOT NULL,
  product_id      TEXT REFERENCES products(id),
  name            TEXT NOT NULL,
  quantity        REAL,
  unit            TEXT,
  rate_paise      INTEGER,                   -- price per unit
  amount_paise    INTEGER                    -- line total
);
CREATE INDEX IF NOT EXISTS idx_items_txn ON transaction_items(transaction_id);
`;

// Columns added after the first release. Old databases get them on start-up.
const TXN_COLUMNS = {
  bill_no: 'INTEGER',      // running bill number; a correction keeps the original's number
  rate_paise: 'INTEGER',   // price per unit for a one-item entry
  supplier: 'TEXT',        // who was paid, for purchases and expenses
  due_date: 'TEXT',        // when udhaar should be paid back (IST YYYY-MM-DD)
  device: 'TEXT',          // which phone recorded it ("Counter phone")
  language: 'TEXT',        // hi | hinglish | en | ta
  confidence: 'TEXT',      // sure | check: "check" entries are flagged to look at again
};

function migrate(db) {
  const have = new Set(db.prepare('PRAGMA table_info(transactions)').all().map((c) => c.name));
  for (const [col, type] of Object.entries(TXN_COLUMNS)) {
    if (!have.has(col)) db.exec(`ALTER TABLE transactions ADD COLUMN ${col} ${type}`);
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_txn_bill ON transactions(bill_no)');
  // a removed customer is hidden, not deleted: their old entries still point at them
  const cust = new Set(db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name));
  if (!cust.has('removed_at')) db.exec('ALTER TABLE customers ADD COLUMN removed_at TEXT');
  numberBills(db);
}

/** Give a bill number to entries that have none, in the order they were written. */
function numberBills(db) {
  const missing = db.prepare("SELECT id FROM transactions WHERE bill_no IS NULL AND type != 'reversal' ORDER BY business_date, created_at, rowid").all();
  if (missing.length) {
    let n = db.prepare('SELECT COALESCE(MAX(bill_no),0) AS n FROM transactions').get().n;
    const set = db.prepare('UPDATE transactions SET bill_no=? WHERE id=?');
    for (const r of missing) set.run(++n, r.id);
  }
}

export function newId(prefix) {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export function openDb(file = process.env.MUNSHI_DB_PATH || './data/munshi.db', { seed = true } = {}) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  // only a brand-new book gets the sample shop; a book the owner cleared stays empty
  const fresh = file === ':memory:' || !fs.existsSync(file);
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  migrate(db);
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM customers').get();
  if (seed && fresh && n === 0) seedSample(db);
  return db;
}

/** Run fn inside a SQLite transaction; rolls back on throw. */
export function tx(db, fn) {
  if (db.isTransaction) return fn(); // nested: the outer call commits or rolls back the lot
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Sample data. Every row is flagged is_sample = 1 and shown with a "Sample"
// badge in the UI, so it is never mistaken for the shopkeeper's own records.
// ---------------------------------------------------------------------------

const SAMPLE_CUSTOMERS = [
  { key: 'ramesh', name: 'Ramesh', aliases: ['रमेश', 'ramesh kumar', 'rameshji'], note: 'Gali no. 3' },
  { key: 'mohan', name: 'Mohan', aliases: ['मोहन', 'mohan lal', 'mohanji'], note: 'Masjid ke paas' },
  { key: 'suresh_y', name: 'Suresh Yadav', aliases: ['सुरेश', 'suresh', 'सुरेश यादव'], note: 'Doodh wale' },
  { key: 'suresh_p', name: 'Suresh Patel', aliases: ['सुरेश', 'suresh', 'सुरेश पटेल'], note: 'Naya ghar, Sector 4' },
  { key: 'sunita', name: 'Sunita Devi', aliases: ['सुनीता', 'sunita', 'sunita didi'], note: 'School teacher' },
  { key: 'imran', name: 'Imran Khan', aliases: ['इमरान', 'imran', 'imran bhai'], note: 'Auto wale' },
  { key: 'lakshmi', name: 'Lakshmi', aliases: ['लक्ष्मी', 'laxmi', 'lakshmi amma'], note: '' },
  { key: 'gopal', name: 'Gopal', aliases: ['गोपाल', 'gopal ji'], note: 'Chai ki tapri' },
];

const SAMPLE_PRODUCTS = [
  { key: 'cheeni', name: 'Cheeni (Sugar)', aliases: ['cheeni', 'chini', 'shakkar', 'sugar', 'चीनी', 'शक्कर'], unit: 'kg', qty: 12, low: 10 },
  { key: 'chawal', name: 'Chawal (Rice)', aliases: ['chawal', 'rice', 'चावल'], unit: 'kg', qty: 40, low: 15 },
  { key: 'atta', name: 'Atta', aliases: ['atta', 'aata', 'flour', 'आटा'], unit: 'kg', qty: 25, low: 10 },
  { key: 'dal', name: 'Toor Dal', aliases: ['dal', 'daal', 'toor', 'arhar', 'दाल'], unit: 'kg', qty: 6, low: 8 },
  { key: 'tel', name: 'Sarson Tel (Oil)', aliases: ['tel', 'oil', 'sarson', 'तेल'], unit: 'litre', qty: 4, low: 5 },
  { key: 'namak', name: 'Namak (Salt)', aliases: ['namak', 'salt', 'नमक'], unit: 'packet', qty: 30, low: 10 },
  { key: 'chai', name: 'Chai Patti (Tea)', aliases: ['chai patti', 'chaipatti', 'patti', 'tea', 'चाय'], unit: 'packet', qty: 3, low: 5 },
  { key: 'gud', name: 'Gud (Jaggery)', aliases: ['gud', 'gur', 'jaggery', 'गुड़', 'गुड'], unit: 'kg', qty: 8, low: 5 },
  { key: 'maggi', name: 'Maggi', aliases: ['maggi', 'noodles', 'मैगी'], unit: 'packet', qty: 48, low: 20 },
  { key: 'sabun', name: 'Sabun (Soap)', aliases: ['sabun', 'soap', 'साबुन'], unit: 'piece', qty: 18, low: 10 },
];

export function seedSample(db, today = istDate()) {
  const now = new Date().toISOString();
  const cid = {};
  const pid = {};
  tx(db, () => {
    const insC = db.prepare('INSERT INTO customers (id,name,aliases,note,is_sample,created_at) VALUES (?,?,?,?,1,?)');
    for (const c of SAMPLE_CUSTOMERS) {
      cid[c.key] = newId('cus');
      insC.run(cid[c.key], c.name, JSON.stringify(c.aliases), c.note || null, now);
    }
    const insP = db.prepare(
      'INSERT INTO products (id,name,aliases,unit,quantity,low_threshold,is_sample,created_at,updated_at) VALUES (?,?,?,?,?,?,1,?,?)',
    );
    for (const p of SAMPLE_PRODUCTS) {
      pid[p.key] = newId('prd');
      insP.run(pid[p.key], p.name, JSON.stringify(p.aliases), p.unit, p.qty, p.low, now, now);
    }

    const insT = db.prepare(`INSERT INTO transactions
      (id,type,amount_paise,customer_id,category,payment_mode,note,source,business_date,is_sample,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,'sample',?,1,?,?)`);
    // [daysAgo, type, rupees, customerKey, category]
    const rows = [
      [6, 'cash_sale', 3800], [6, 'credit_sale', 1200, 'mohan'], [6, 'expense', 450, null, 'transport'],
      [5, 'cash_sale', 4200], [5, 'credit_sale', 650, 'suresh_y'], [5, 'stock_purchase', 5200, null, 'stock'],
      [4, 'cash_sale', 3100], [4, 'credit_sale', 900, 'sunita'], [4, 'expense', 2500, null, 'rent'],
      [3, 'cash_sale', 4600], [3, 'credit_sale', 300, 'imran'], [3, 'collection', 400, 'sunita'],
      [2, 'cash_sale', 3900], [2, 'credit_sale', 750, 'suresh_p'], [2, 'expense', 1200, null, 'electricity'],
      [1, 'cash_sale', 4100], [1, 'credit_sale', 200, 'gopal'], [1, 'expense', 120, null, 'chai-nashta'],
      [1, 'stock_purchase', 2800, null, 'stock'], [1, 'collection', 250, 'imran'],
    ];
    for (const [ago, type, rupees, ck, cat] of rows) {
      const id = newId('txn');
      insT.run(
        id, type, rupees * 100, ck ? cid[ck] : null, cat || null,
        type === 'credit_sale' ? 'credit' : 'cash', null, addDays(today, -ago), now, now,
      );
    }
  });
  numberBills(db);
}
