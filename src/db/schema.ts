import type { Database, SqlValue } from 'sql.js';

export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS organization_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  company_name TEXT NOT NULL,
  bpn_number TEXT NOT NULL,
  address_line_1 TEXT NOT NULL,
  address_line_2 TEXT NOT NULL,
  country TEXT NOT NULL,
  phone TEXT NOT NULL,
  mobile TEXT NOT NULL,
  website TEXT NOT NULL,
  bank_title TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  bank_branch TEXT NOT NULL,
  bank_city TEXT NOT NULL,
  bank_account_name TEXT NOT NULL,
  bank_account_number TEXT NOT NULL,
  cash_payment_note TEXT NOT NULL,
  tagline TEXT NOT NULL,
  default_fx_rate_micros INTEGER NOT NULL CHECK (default_fx_rate_micros > 0),
  next_estimate_num INTEGER NOT NULL DEFAULT 101,
  next_invoice_num INTEGER NOT NULL DEFAULT 645,
  next_receipt_num INTEGER NOT NULL DEFAULT 301
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('ASSET','LIABILITY','EQUITY','INCOME','COGS','EXPENSE','FX')),
  normal_balance TEXT NOT NULL CHECK (normal_balance IN ('DEBIT','CREDIT')),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('USD','ZIG','MULTI')),
  is_system INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS journal_entries (
  id TEXT PRIMARY KEY,
  entry_number TEXT NOT NULL UNIQUE,
  entry_date TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('OPENING','INVOICE','RECEIPT','EXPENSE','BILL_PAYMENT','INVENTORY_RESTOCK','INVENTORY_ADJ','MANUAL','REVERSAL')),
  source_id TEXT,
  memo TEXT NOT NULL,
  fx_rate_micros INTEGER NOT NULL CHECK (fx_rate_micros > 0),
  reversed_entry_id TEXT,
  reconciled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS journal_lines (
  id TEXT PRIMARY KEY,
  journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  debit_usd_cents INTEGER NOT NULL DEFAULT 0 CHECK (debit_usd_cents >= 0),
  credit_usd_cents INTEGER NOT NULL DEFAULT 0 CHECK (credit_usd_cents >= 0),
  debit_zig_cents INTEGER NOT NULL DEFAULT 0 CHECK (debit_zig_cents >= 0),
  credit_zig_cents INTEGER NOT NULL DEFAULT 0 CHECK (credit_zig_cents >= 0),
  line_memo TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  item_type TEXT NOT NULL CHECK (item_type IN ('PRODUCT','SERVICE')),
  unit_cost_usd_cents INTEGER NOT NULL DEFAULT 0 CHECK (unit_cost_usd_cents >= 0),
  unit_price_usd_cents INTEGER NOT NULL DEFAULT 0 CHECK (unit_price_usd_cents >= 0),
  stock_qty REAL NOT NULL DEFAULT 0,
  reorder_level REAL NOT NULL DEFAULT 5,
  income_account_id TEXT NOT NULL REFERENCES accounts(id),
  cogs_account_id TEXT NOT NULL REFERENCES accounts(id),
  asset_account_id TEXT NOT NULL REFERENCES accounts(id),
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id),
  movement_date TEXT NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('OPENING','PURCHASE','SALE','ADJUSTMENT','VOID_RETURN')),
  qty_delta REAL NOT NULL,
  unit_cost_usd_cents INTEGER NOT NULL DEFAULT 0,
  reference_type TEXT NOT NULL,
  reference_id TEXT,
  memo TEXT NOT NULL DEFAULT '',
  journal_entry_id TEXT REFERENCES journal_entries(id)
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vendors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS estimates (
  id TEXT PRIMARY KEY,
  estimate_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  issue_date TEXT NOT NULL,
  valid_until TEXT NOT NULL,
  fx_rate_micros INTEGER NOT NULL CHECK (fx_rate_micros > 0),
  status TEXT NOT NULL CHECK (status IN ('DRAFT','SENT','ACCEPTED','CONVERTED','DECLINED')),
  total_usd_cents INTEGER NOT NULL DEFAULT 0,
  total_zig_cents INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  converted_invoice_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS estimate_lines (
  id TEXT PRIMARY KEY,
  estimate_id TEXT NOT NULL REFERENCES estimates(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES items(id),
  description TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price_usd_cents INTEGER NOT NULL DEFAULT 0,
  unit_price_zig_cents INTEGER NOT NULL DEFAULT 0,
  amount_usd_cents INTEGER NOT NULL DEFAULT 0,
  amount_zig_cents INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  estimate_id TEXT REFERENCES estimates(id),
  issue_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  fx_rate_micros INTEGER NOT NULL CHECK (fx_rate_micros > 0),
  status TEXT NOT NULL CHECK (status IN ('DRAFT','SENT','PARTIAL','PAID','OVERDUE','VOID')),
  total_usd_cents INTEGER NOT NULL DEFAULT 0,
  total_zig_cents INTEGER NOT NULL DEFAULT 0,
  paid_usd_cents INTEGER NOT NULL DEFAULT 0,
  paid_zig_cents INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  journal_entry_id TEXT REFERENCES journal_entries(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoice_lines (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES items(id),
  description TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price_usd_cents INTEGER NOT NULL DEFAULT 0,
  unit_price_zig_cents INTEGER NOT NULL DEFAULT 0,
  amount_usd_cents INTEGER NOT NULL DEFAULT 0,
  amount_zig_cents INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY,
  receipt_number TEXT NOT NULL UNIQUE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  payment_date TEXT NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('USD_CASH','ZIG_BANK')),
  deposit_account_id TEXT NOT NULL REFERENCES accounts(id),
  fx_rate_micros INTEGER NOT NULL CHECK (fx_rate_micros > 0),
  amount_paid_usd_cents INTEGER NOT NULL DEFAULT 0,
  amount_paid_zig_cents INTEGER NOT NULL DEFAULT 0,
  settled_invoice_usd_cents INTEGER NOT NULL DEFAULT 0,
  fx_gain_loss_usd_cents INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  journal_entry_id TEXT REFERENCES journal_entries(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  vendor_id TEXT REFERENCES vendors(id),
  expense_date TEXT NOT NULL,
  category_account_id TEXT NOT NULL REFERENCES accounts(id),
  payment_account_id TEXT NOT NULL REFERENCES accounts(id),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('USD','ZIG')),
  fx_rate_micros INTEGER NOT NULL CHECK (fx_rate_micros > 0),
  amount_usd_cents INTEGER NOT NULL DEFAULT 0,
  amount_zig_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('PAID','UNPAID')),
  reference TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  journal_entry_id TEXT REFERENCES journal_entries(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS credit_notes (
  id TEXT PRIMARY KEY,
  credit_note_number TEXT NOT NULL UNIQUE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  issue_date TEXT NOT NULL,
  fx_rate_micros INTEGER NOT NULL CHECK (fx_rate_micros > 0),
  reason TEXT NOT NULL DEFAULT '',
  restock_items INTEGER NOT NULL DEFAULT 1,
  total_usd_cents INTEGER NOT NULL DEFAULT 0,
  total_zig_cents INTEGER NOT NULL DEFAULT 0,
  journal_entry_id TEXT REFERENCES journal_entries(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS credit_note_lines (
  id TEXT PRIMARY KEY,
  credit_note_id TEXT NOT NULL REFERENCES credit_notes(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES items(id),
  description TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price_usd_cents INTEGER NOT NULL DEFAULT 0,
  unit_price_zig_cents INTEGER NOT NULL DEFAULT 0,
  amount_usd_cents INTEGER NOT NULL DEFAULT 0,
  amount_zig_cents INTEGER NOT NULL DEFAULT 0,
  restocked INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS bank_transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  tx_date TEXT NOT NULL,
  description TEXT NOT NULL,
  reference TEXT NOT NULL DEFAULT '',
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('UNMATCHED','MATCHED','IGNORED')),
  matched_journal_entry_id TEXT REFERENCES journal_entries(id),
  imported_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recurring_invoices (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  frequency TEXT NOT NULL CHECK (frequency IN ('WEEKLY','MONTHLY','QUARTERLY','ANNUALLY')),
  start_date TEXT NOT NULL,
  next_run_date TEXT NOT NULL,
  payment_terms_days INTEGER NOT NULL DEFAULT 14,
  auto_post INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  fx_rate_micros INTEGER NOT NULL CHECK (fx_rate_micros > 0),
  total_usd_cents INTEGER NOT NULL DEFAULT 0,
  total_zig_cents INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  last_generated_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recurring_invoice_lines (
  id TEXT PRIMARY KEY,
  recurring_invoice_id TEXT NOT NULL REFERENCES recurring_invoices(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES items(id),
  description TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price_usd_cents INTEGER NOT NULL DEFAULT 0,
  unit_price_zig_cents INTEGER NOT NULL DEFAULT 0,
  amount_usd_cents INTEGER NOT NULL DEFAULT 0,
  amount_zig_cents INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  po_number TEXT NOT NULL UNIQUE,
  vendor_id TEXT NOT NULL REFERENCES vendors(id),
  order_date TEXT NOT NULL,
  expected_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DRAFT','SENT','RECEIVED','CANCELLED')),
  fx_rate_micros INTEGER NOT NULL CHECK (fx_rate_micros > 0),
  total_usd_cents INTEGER NOT NULL DEFAULT 0,
  total_zig_cents INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  received_date TEXT,
  expense_id TEXT REFERENCES expenses(id),
  journal_entry_id TEXT REFERENCES journal_entries(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_order_lines (
  id TEXT PRIMARY KEY,
  purchase_order_id TEXT NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES items(id),
  description TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_cost_usd_cents INTEGER NOT NULL DEFAULT 0,
  unit_cost_zig_cents INTEGER NOT NULL DEFAULT 0,
  amount_usd_cents INTEGER NOT NULL DEFAULT 0,
  amount_zig_cents INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON journal_lines(journal_entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines(account_id);
CREATE INDEX IF NOT EXISTS idx_journal_entries_date ON journal_entries(entry_date);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_receipts_invoice ON receipts(invoice_id);
CREATE INDEX IF NOT EXISTS idx_credit_notes_invoice ON credit_notes(invoice_id);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_item ON inventory_movements(item_id);
CREATE INDEX IF NOT EXISTS idx_bank_tx_account_date ON bank_transactions(account_id, tx_date);
CREATE INDEX IF NOT EXISTS idx_recurring_next_run ON recurring_invoices(active, next_run_date);
CREATE INDEX IF NOT EXISTS idx_po_vendor ON purchase_orders(vendor_id);
`;

export function ensureSchemaMigrations(db: Database): void {
  db.run(SCHEMA_SQL);
  const cols = queryAll<{ name: string }>(db, 'PRAGMA table_info(organization_settings)');
  const colNames = new Set(cols.map((c) => String(c.name)));
  if (!colNames.has('next_credit_note_num')) {
    db.run('ALTER TABLE organization_settings ADD COLUMN next_credit_note_num INTEGER NOT NULL DEFAULT 1;');
  }
  if (!colNames.has('next_po_num')) {
    db.run('ALTER TABLE organization_settings ADD COLUMN next_po_num INTEGER NOT NULL DEFAULT 1;');
  }
}

export function queryAll<T extends Record<string, unknown>>(
  db: Database,
  sql: string,
  params: SqlValue[] = []
): T[] {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as T);
    }
    return rows;
  } finally {
    stmt.free();
  }
}

export function queryOne<T extends Record<string, unknown>>(
  db: Database,
  sql: string,
  params: SqlValue[] = []
): T | null {
  const rows = queryAll<T>(db, sql, params);
  return rows.length > 0 ? rows[0] : null;
}

export function execRun(db: Database, sql: string, params: SqlValue[] = []): void {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    stmt.step();
  } finally {
    stmt.free();
  }
}
