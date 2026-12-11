import type { Database, SqlValue } from 'sql.js';
import { execRun, queryAll, queryOne } from './schema.ts';
import type {
  Account,
  AccountType,
  AccountWithBalance,
  AgingBuckets,
  AgingItemDetail,
  AgingPartyRow,
  AgingReport,
  BalanceSheetReport,
  BankMatchSuggestion,
  BankTransaction,
  BankTransactionStatus,
  CashFlowReport,
  CreditNote,
  CreditNoteLine,
  Customer,
  CustomerStatement,
  DocumentLine,
  Estimate,
  EstimateStatus,
  Expense,
  InventoryMovement,
  Invoice,
  InvoiceStatus,
  Item,
  ItemType,
  JournalEntry,
  JournalLine,
  JournalSourceType,
  NormalBalance,
  OrganizationSettings,
  PaymentMethod,
  ProfitAndLossReport,
  PurchaseOrder,
  PurchaseOrderLine,
  PurchaseOrderStatus,
  Receipt,
  RecurringFrequency,
  RecurringInvoice,
  RecurringInvoiceLine,
  ReportLine,
  ResetCounts,
  ResetOptions,
  ResetResult,
  StatementLine,
  TrialBalanceRow,
  UnpaidInvoiceSummary,
  Vendor,
} from '../types/accounting.ts';
import {
  newId,
  padDocNumber,
  todayIso,
  usdCentsToZigCents,
  zigCentsToUsdCents,
} from '../utils/currency.ts';
import type { ParsedCustomerCsvRow, ParsedItemCsvRow } from '../utils/csvParser.ts';

interface JournalLineInput {
  accountId: string;
  debitUsdCents: number;
  creditUsdCents: number;
  debitZigCents: number;
  creditZigCents: number;
  lineMemo?: string;
}

function nextJournalNumber(db: Database): string {
  const row = queryOne<{ cnt: number }>(db, 'SELECT COUNT(*) AS cnt FROM journal_entries');
  const next = (row?.cnt ?? 0) + 1;
  return `JE-${String(next).padStart(4, '0')}`;
}

function insertBalancedJournalEntry(
  db: Database,
  params: {
    entryDate: string;
    sourceType: JournalSourceType;
    sourceId: string | null;
    memo: string;
    fxRateMicros: number;
    reversedEntryId?: string | null;
    reconciled?: boolean;
    lines: JournalLineInput[];
  }
): string {
  if (params.lines.length < 2) {
    throw new Error('Journal entry must contain at least two lines.');
  }

  let sumDebUsd = 0;
  let sumCredUsd = 0;
  let sumDebZig = 0;
  let sumCredZig = 0;

  for (const line of params.lines) {
    if (
      line.debitUsdCents < 0 ||
      line.creditUsdCents < 0 ||
      line.debitZigCents < 0 ||
      line.creditZigCents < 0
    ) {
      throw new Error('Journal line amounts cannot be negative.');
    }
    sumDebUsd += line.debitUsdCents;
    sumCredUsd += line.creditUsdCents;
    sumDebZig += line.debitZigCents;
    sumCredZig += line.creditZigCents;
  }

  if (sumDebUsd !== sumCredUsd) {
    throw new Error(
      `Unbalanced USD journal entry: debits (${sumDebUsd}) !== credits (${sumCredUsd}).`
    );
  }
  if (sumDebZig !== sumCredZig) {
    throw new Error(
      `Unbalanced ZiG journal entry: debits (${sumDebZig}) !== credits (${sumCredZig}).`
    );
  }

  const jeId = newId('je');
  const entryNumber = nextJournalNumber(db);
  const now = new Date().toISOString();

  execRun(
    db,
    `INSERT INTO journal_entries (
      id, entry_number, entry_date, source_type, source_id, memo, fx_rate_micros,
      reversed_entry_id, reconciled, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      jeId,
      entryNumber,
      params.entryDate,
      params.sourceType,
      params.sourceId,
      params.memo,
      params.fxRateMicros,
      params.reversedEntryId ?? null,
      params.reconciled ? 1 : 0,
      now,
    ]
  );

  for (const line of params.lines) {
    if (
      line.debitUsdCents === 0 &&
      line.creditUsdCents === 0 &&
      line.debitZigCents === 0 &&
      line.creditZigCents === 0
    ) {
      continue;
    }
    execRun(
      db,
      `INSERT INTO journal_lines (
        id, journal_entry_id, account_id,
        debit_usd_cents, credit_usd_cents, debit_zig_cents, credit_zig_cents, line_memo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId('jl'),
        jeId,
        line.accountId,
        line.debitUsdCents,
        line.creditUsdCents,
        line.debitZigCents,
        line.creditZigCents,
        line.lineMemo ?? '',
      ]
    );
  }

  return jeId;
}

// ---------- Organization Settings ----------

export function getOrganizationSettings(db: Database): OrganizationSettings {
  const row = queryOne<Record<string, unknown>>(
    db,
    'SELECT * FROM organization_settings WHERE id = 1'
  );
  if (!row) {
    throw new Error('Organization settings missing.');
  }
  return {
    id: Number(row.id),
    companyName: String(row.company_name),
    bpnNumber: String(row.bpn_number),
    addressLine1: String(row.address_line_1),
    addressLine2: String(row.address_line_2),
    country: String(row.country),
    phone: String(row.phone),
    mobile: String(row.mobile),
    website: String(row.website),
    bankTitle: String(row.bank_title),
    bankName: String(row.bank_name),
    bankBranch: String(row.bank_branch),
    bankCity: String(row.bank_city),
    bankAccountName: String(row.bank_account_name),
    bankAccountNumber: String(row.bank_account_number),
    cashPaymentNote: String(row.cash_payment_note),
    tagline: String(row.tagline),
    defaultFxRateMicros: Number(row.default_fx_rate_micros),
    nextEstimateNum: Number(row.next_estimate_num),
    nextInvoiceNum: Number(row.next_invoice_num),
    nextReceiptNum: Number(row.next_receipt_num),
    nextCreditNoteNum: Number(row.next_credit_note_num ?? 1),
    nextPoNum: Number(row.next_po_num ?? 1),
  };
}

export function updateOrganizationSettings(
  db: Database,
  settings: OrganizationSettings
): void {
  execRun(
    db,
    `UPDATE organization_settings SET
      company_name = ?, bpn_number = ?, address_line_1 = ?, address_line_2 = ?, country = ?,
      phone = ?, mobile = ?, website = ?,
      bank_title = ?, bank_name = ?, bank_branch = ?, bank_city = ?,
      bank_account_name = ?, bank_account_number = ?, cash_payment_note = ?,
      tagline = ?, default_fx_rate_micros = ?,
      next_estimate_num = ?, next_invoice_num = ?, next_receipt_num = ?
    WHERE id = 1`,
    [
      settings.companyName,
      settings.bpnNumber,
      settings.addressLine1,
      settings.addressLine2,
      settings.country,
      settings.phone,
      settings.mobile,
      settings.website,
      settings.bankTitle,
      settings.bankName,
      settings.bankBranch,
      settings.bankCity,
      settings.bankAccountName,
      settings.bankAccountNumber,
      settings.cashPaymentNote,
      settings.tagline,
      settings.defaultFxRateMicros,
      settings.nextEstimateNum,
      settings.nextInvoiceNum,
      settings.nextReceiptNum,
    ]
  );
}

// ---------- Accounts & General Ledger ----------

export function getAccountsWithBalances(db: Database): AccountWithBalance[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT a.*,
      COALESCE(SUM(jl.debit_usd_cents), 0) AS debit_usd,
      COALESCE(SUM(jl.credit_usd_cents), 0) AS credit_usd,
      COALESCE(SUM(jl.debit_zig_cents), 0) AS debit_zig,
      COALESCE(SUM(jl.credit_zig_cents), 0) AS credit_zig
    FROM accounts a
    LEFT JOIN journal_lines jl ON jl.account_id = a.id
    GROUP BY a.id
    ORDER BY a.code ASC`
  );

  return rows.map((r) => {
    const normalBalance = String(r.normal_balance) as NormalBalance;
    const debUsd = Number(r.debit_usd);
    const credUsd = Number(r.credit_usd);
    const debZig = Number(r.debit_zig);
    const credZig = Number(r.credit_zig);
    const balUsd = normalBalance === 'DEBIT' ? debUsd - credUsd : credUsd - debUsd;
    const balZig = normalBalance === 'DEBIT' ? debZig - credZig : credZig - debZig;
    return {
      id: String(r.id),
      code: String(r.code),
      name: String(r.name),
      type: String(r.type) as AccountType,
      normalBalance,
      currencyCode: String(r.currency_code) as 'USD' | 'ZIG' | 'MULTI',
      isSystem: Number(r.is_system) === 1,
      debitUsdCents: debUsd,
      creditUsdCents: credUsd,
      debitZigCents: debZig,
      creditZigCents: credZig,
      balanceUsdCents: balUsd,
      balanceZigCents: balZig,
    };
  });
}

export function createAccount(
  db: Database,
  input: {
    code: string;
    name: string;
    type: AccountType;
    currencyCode: 'USD' | 'ZIG' | 'MULTI';
  }
): Account {
  const normalBalance: NormalBalance =
    input.type === 'ASSET' || input.type === 'COGS' || input.type === 'EXPENSE'
      ? 'DEBIT'
      : 'CREDIT';
  const id = newId('acc');
  execRun(
    db,
    `INSERT INTO accounts (id, code, name, type, normal_balance, currency_code, is_system)
     VALUES (?, ?, ?, ?, ?, ?, 0)`,
    [id, input.code.trim(), input.name.trim(), input.type, normalBalance, input.currencyCode]
  );
  return {
    id,
    code: input.code.trim(),
    name: input.name.trim(),
    type: input.type,
    normalBalance,
    currencyCode: input.currencyCode,
    isSystem: false,
  };
}

export function getJournalEntries(db: Database): JournalEntry[] {
  const entries = queryAll<Record<string, unknown>>(
    db,
    `SELECT * FROM journal_entries ORDER BY entry_date DESC, entry_number DESC`
  );
  const lines = queryAll<Record<string, unknown>>(
    db,
    `SELECT jl.*, a.code AS account_code, a.name AS account_name, a.type AS account_type
     FROM journal_lines jl
     JOIN accounts a ON a.id = jl.account_id
     ORDER BY jl.id ASC`
  );

  const linesByEntry = new Map<string, JournalLine[]>();
  for (const l of lines) {
    const jeId = String(l.journal_entry_id);
    const list = linesByEntry.get(jeId) ?? [];
    list.push({
      id: String(l.id),
      journalEntryId: jeId,
      accountId: String(l.account_id),
      accountCode: String(l.account_code),
      accountName: String(l.account_name),
      accountType: String(l.account_type) as AccountType,
      debitUsdCents: Number(l.debit_usd_cents),
      creditUsdCents: Number(l.credit_usd_cents),
      debitZigCents: Number(l.debit_zig_cents),
      creditZigCents: Number(l.credit_zig_cents),
      lineMemo: String(l.line_memo ?? ''),
    });
    linesByEntry.set(jeId, list);
  }

  return entries.map((e) => ({
    id: String(e.id),
    entryNumber: String(e.entry_number),
    entryDate: String(e.entry_date),
    sourceType: String(e.source_type) as JournalSourceType,
    sourceId: e.source_id ? String(e.source_id) : null,
    memo: String(e.memo),
    fxRateMicros: Number(e.fx_rate_micros),
    reversedEntryId: e.reversed_entry_id ? String(e.reversed_entry_id) : null,
    reconciled: Number(e.reconciled) === 1,
    createdAt: String(e.created_at),
    lines: linesByEntry.get(String(e.id)) ?? [],
  }));
}

export function postManualJournalEntry(
  db: Database,
  input: {
    entryDate: string;
    memo: string;
    fxRateMicros: number;
    lines: Array<{
      accountId: string;
      debitUsdCents: number;
      creditUsdCents: number;
      lineMemo?: string;
    }>;
  }
): string {
  db.run('BEGIN IMMEDIATE;');
  try {
    const jeLines: JournalLineInput[] = input.lines.map((l) => ({
      accountId: l.accountId,
      debitUsdCents: l.debitUsdCents,
      creditUsdCents: l.creditUsdCents,
      debitZigCents: usdCentsToZigCents(l.debitUsdCents, input.fxRateMicros),
      creditZigCents: usdCentsToZigCents(l.creditUsdCents, input.fxRateMicros),
      lineMemo: l.lineMemo ?? '',
    }));

    const id = insertBalancedJournalEntry(db, {
      entryDate: input.entryDate,
      sourceType: 'MANUAL',
      sourceId: null,
      memo: input.memo,
      fxRateMicros: input.fxRateMicros,
      lines: jeLines,
    });
    db.run('COMMIT;');
    return id;
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function toggleJournalReconciled(db: Database, entryId: string): void {
  execRun(
    db,
    `UPDATE journal_entries SET reconciled = CASE WHEN reconciled = 1 THEN 0 ELSE 1 END WHERE id = ?`,
    [entryId]
  );
}

// ---------- Inventory & Catalog ----------

export function getItems(db: Database): Item[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT * FROM items WHERE active = 1 ORDER BY item_type ASC, name ASC`
  );
  return rows.map((r) => ({
    id: String(r.id),
    sku: String(r.sku),
    name: String(r.name),
    description: String(r.description ?? ''),
    itemType: String(r.item_type) as ItemType,
    unitCostUsdCents: Number(r.unit_cost_usd_cents),
    unitPriceUsdCents: Number(r.unit_price_usd_cents),
    stockQty: Number(r.stock_qty),
    reorderLevel: Number(r.reorder_level),
    incomeAccountId: String(r.income_account_id),
    cogsAccountId: String(r.cogs_account_id),
    assetAccountId: String(r.asset_account_id),
    active: Number(r.active) === 1,
  }));
}

export function saveItem(
  db: Database,
  input: {
    id?: string;
    sku: string;
    name: string;
    description: string;
    itemType: ItemType;
    unitCostUsdCents: number;
    unitPriceUsdCents: number;
    stockQty: number;
    reorderLevel: number;
  }
): string {
  const incomeAcc = input.itemType === 'PRODUCT' ? 'acc_hw_sales' : 'acc_sales';
  if (input.id) {
    execRun(
      db,
      `UPDATE items SET
        sku = ?, name = ?, description = ?, item_type = ?,
        unit_cost_usd_cents = ?, unit_price_usd_cents = ?, reorder_level = ?,
        income_account_id = ?
       WHERE id = ?`,
      [
        input.sku.trim().toUpperCase(),
        input.name.trim(),
        input.description.trim(),
        input.itemType,
        input.unitCostUsdCents,
        input.unitPriceUsdCents,
        input.reorderLevel,
        incomeAcc,
        input.id,
      ]
    );
    return input.id;
  }

  const settings = getOrganizationSettings(db);
  const id = newId('item');

  db.run('BEGIN IMMEDIATE;');
  try {
    execRun(
      db,
      `INSERT INTO items (
        id, sku, name, description, item_type,
        unit_cost_usd_cents, unit_price_usd_cents, stock_qty, reorder_level,
        income_account_id, cogs_account_id, asset_account_id, active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'acc_cogs', 'acc_inventory', 1)`,
      [
        id,
        input.sku.trim().toUpperCase(),
        input.name.trim(),
        input.description.trim(),
        input.itemType,
        input.unitCostUsdCents,
        input.unitPriceUsdCents,
        input.itemType === 'PRODUCT' ? input.stockQty : 0,
        input.reorderLevel,
        incomeAcc,
      ]
    );

    if (input.itemType === 'PRODUCT' && input.stockQty > 0 && input.unitCostUsdCents > 0) {
      const valUsd = Math.round(input.stockQty * input.unitCostUsdCents);
      const valZig = usdCentsToZigCents(valUsd, settings.defaultFxRateMicros);
      const jeId = insertBalancedJournalEntry(db, {
        entryDate: todayIso(),
        sourceType: 'INVENTORY_ADJ',
        sourceId: id,
        memo: `Initial stock valuation: ${input.name.trim()} (${input.stockQty} units)`,
        fxRateMicros: settings.defaultFxRateMicros,
        lines: [
          {
            accountId: 'acc_inventory',
            debitUsdCents: valUsd,
            creditUsdCents: 0,
            debitZigCents: valZig,
            creditZigCents: 0,
            lineMemo: `Opening stock ${input.sku}`,
          },
          {
            accountId: 'acc_equity',
            debitUsdCents: 0,
            creditUsdCents: valUsd,
            debitZigCents: 0,
            creditZigCents: valZig,
            lineMemo: 'Owner stock contribution',
          },
        ],
      });
      execRun(
        db,
        `INSERT INTO inventory_movements (
          id, item_id, movement_date, movement_type, qty_delta, unit_cost_usd_cents,
          reference_type, reference_id, memo, journal_entry_id
        ) VALUES (?, ?, ?, 'OPENING', ?, ?, 'ITEM', ?, ?, ?)`,
        [
          newId('mov'),
          id,
          todayIso(),
          input.stockQty,
          input.unitCostUsdCents,
          id,
          `Initial stock for ${input.name.trim()}`,
          jeId,
        ]
      );
    }

    db.run('COMMIT;');
    return id;
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function restockOrAdjustInventory(
  db: Database,
  input: {
    itemId: string;
    mode: 'PURCHASE' | 'ADJUSTMENT';
    qtyDelta: number; // positive for purchase, positive or negative for adjustment
    unitCostUsdCents: number;
    paymentAccountId?: string;
    fxRateMicros: number;
    date: string;
    memo: string;
  }
): void {
  if (input.qtyDelta === 0) {
    throw new Error('Quantity change cannot be zero.');
  }
  const item = queryOne<Record<string, unknown>>(
    db,
    'SELECT * FROM items WHERE id = ?',
    [input.itemId]
  );
  if (!item) throw new Error('Item not found.');
  if (String(item.item_type) !== 'PRODUCT') {
    throw new Error('Only tracked products have stock quantities.');
  }

  const oldQty = Number(item.stock_qty);
  const oldCost = Number(item.unit_cost_usd_cents);
  const newQty = oldQty + input.qtyDelta;
  if (newQty < 0) {
    throw new Error('Adjustment would reduce stock below zero.');
  }

  db.run('BEGIN IMMEDIATE;');
  try {
    let nextWac = oldCost;
    if (input.mode === 'PURCHASE' && input.qtyDelta > 0) {
      const totalOldVal = oldQty * oldCost;
      const totalNewVal = input.qtyDelta * input.unitCostUsdCents;
      nextWac = newQty > 0 ? Math.round((totalOldVal + totalNewVal) / newQty) : input.unitCostUsdCents;
    }

    execRun(
      db,
      `UPDATE items SET stock_qty = ?, unit_cost_usd_cents = ? WHERE id = ?`,
      [newQty, nextWac, input.itemId]
    );

    const costBasis = input.mode === 'PURCHASE' ? input.unitCostUsdCents : oldCost;
    const totalUsd = Math.round(Math.abs(input.qtyDelta) * costBasis);
    const totalZig = usdCentsToZigCents(totalUsd, input.fxRateMicros);

    let jeId: string | null = null;
    if (totalUsd > 0) {
      if (input.mode === 'PURCHASE') {
        const payAcc = input.paymentAccountId || 'acc_cash_usd';
        jeId = insertBalancedJournalEntry(db, {
          entryDate: input.date,
          sourceType: 'INVENTORY_RESTOCK',
          sourceId: input.itemId,
          memo: input.memo || `Restock ${String(item.name)} (+${input.qtyDelta})`,
          fxRateMicros: input.fxRateMicros,
          lines: [
            {
              accountId: String(item.asset_account_id),
              debitUsdCents: totalUsd,
              creditUsdCents: 0,
              debitZigCents: totalZig,
              creditZigCents: 0,
              lineMemo: `Restocked ${input.qtyDelta} × ${String(item.sku)}`,
            },
            {
              accountId: payAcc,
              debitUsdCents: 0,
              creditUsdCents: totalUsd,
              debitZigCents: 0,
              creditZigCents: totalZig,
              lineMemo: 'Inventory purchase settlement',
            },
          ],
        });
      } else {
        const isIncrease = input.qtyDelta > 0;
        jeId = insertBalancedJournalEntry(db, {
          entryDate: input.date,
          sourceType: 'INVENTORY_ADJ',
          sourceId: input.itemId,
          memo: input.memo || `Stock adjustment: ${String(item.name)} (${input.qtyDelta})`,
          fxRateMicros: input.fxRateMicros,
          lines: [
            {
              accountId: String(item.asset_account_id),
              debitUsdCents: isIncrease ? totalUsd : 0,
              creditUsdCents: isIncrease ? 0 : totalUsd,
              debitZigCents: isIncrease ? totalZig : 0,
              creditZigCents: isIncrease ? 0 : totalZig,
              lineMemo: 'Stock count adjustment',
            },
            {
              accountId: String(item.cogs_account_id),
              debitUsdCents: isIncrease ? 0 : totalUsd,
              creditUsdCents: isIncrease ? totalUsd : 0,
              debitZigCents: isIncrease ? 0 : totalZig,
              creditZigCents: isIncrease ? totalZig : 0,
              lineMemo: 'Inventory shrinkage/adjustment offset',
            },
          ],
        });
      }
    }

    execRun(
      db,
      `INSERT INTO inventory_movements (
        id, item_id, movement_date, movement_type, qty_delta, unit_cost_usd_cents,
        reference_type, reference_id, memo, journal_entry_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId('mov'),
        input.itemId,
        input.date,
        input.mode,
        input.qtyDelta,
        costBasis,
        input.mode,
        input.itemId,
        input.memo,
        jeId,
      ]
    );

    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function getInventoryMovements(db: Database): InventoryMovement[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT m.*, i.name AS item_name, i.sku AS sku
     FROM inventory_movements m
     JOIN items i ON i.id = m.item_id
     ORDER BY m.movement_date DESC, m.rowid DESC
     LIMIT 100`
  );
  return rows.map((r) => ({
    id: String(r.id),
    itemId: String(r.item_id),
    itemName: String(r.item_name),
    sku: String(r.sku),
    movementDate: String(r.movement_date),
    movementType: String(r.movement_type) as InventoryMovement['movementType'],
    qtyDelta: Number(r.qty_delta),
    unitCostUsdCents: Number(r.unit_cost_usd_cents),
    referenceType: String(r.reference_type),
    referenceId: r.reference_id ? String(r.reference_id) : null,
    memo: String(r.memo ?? ''),
    journalEntryId: r.journal_entry_id ? String(r.journal_entry_id) : null,
  }));
}

// ---------- Customers & Vendors ----------

export function getCustomers(db: Database): Customer[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT c.*,
      COALESCE(SUM(CASE WHEN i.status NOT IN ('DRAFT','VOID') THEN i.total_usd_cents ELSE 0 END), 0) AS billed_usd,
      COALESCE(SUM(CASE WHEN i.status NOT IN ('DRAFT','VOID') THEN MAX(0, i.total_usd_cents - i.paid_usd_cents - COALESCE(cn.cred_usd, 0)) ELSE 0 END), 0) AS outstanding_usd
    FROM customers c
    LEFT JOIN invoices i ON i.customer_id = c.id
    LEFT JOIN (
      SELECT invoice_id, SUM(total_usd_cents) AS cred_usd
      FROM credit_notes
      GROUP BY invoice_id
    ) cn ON cn.invoice_id = i.id
    GROUP BY c.id
    ORDER BY c.name ASC`
  );
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    email: String(r.email ?? ''),
    phone: String(r.phone ?? ''),
    address: String(r.address ?? ''),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
    billedUsdCents: Number(r.billed_usd),
    outstandingUsdCents: Number(r.outstanding_usd),
  }));
}

export function saveCustomer(
  db: Database,
  input: { id?: string; name: string; email: string; phone: string; address: string; notes: string }
): string {
  if (input.id) {
    execRun(
      db,
      `UPDATE customers SET name = ?, email = ?, phone = ?, address = ?, notes = ? WHERE id = ?`,
      [input.name.trim(), input.email.trim(), input.phone.trim(), input.address.trim(), input.notes.trim(), input.id]
    );
    return input.id;
  }
  const id = newId('cust');
  execRun(
    db,
    `INSERT INTO customers (id, name, email, phone, address, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.name.trim(),
      input.email.trim(),
      input.phone.trim(),
      input.address.trim(),
      input.notes.trim(),
      new Date().toISOString(),
    ]
  );
  return id;
}

export function getVendors(db: Database): Vendor[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT v.*,
      COALESCE(SUM(e.amount_usd_cents), 0) AS spent_usd,
      COALESCE(SUM(CASE WHEN e.status = 'UNPAID' THEN e.amount_usd_cents ELSE 0 END), 0) AS unpaid_usd
    FROM vendors v
    LEFT JOIN expenses e ON e.vendor_id = v.id
    GROUP BY v.id
    ORDER BY v.name ASC`
  );
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    email: String(r.email ?? ''),
    phone: String(r.phone ?? ''),
    address: String(r.address ?? ''),
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
    totalSpentUsdCents: Number(r.spent_usd),
    unpaidUsdCents: Number(r.unpaid_usd),
  }));
}

export function saveVendor(
  db: Database,
  input: { id?: string; name: string; email: string; phone: string; address: string; notes: string }
): string {
  if (input.id) {
    execRun(
      db,
      `UPDATE vendors SET name = ?, email = ?, phone = ?, address = ?, notes = ? WHERE id = ?`,
      [input.name.trim(), input.email.trim(), input.phone.trim(), input.address.trim(), input.notes.trim(), input.id]
    );
    return input.id;
  }
  const id = newId('vend');
  execRun(
    db,
    `INSERT INTO vendors (id, name, email, phone, address, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.name.trim(),
      input.email.trim(),
      input.phone.trim(),
      input.address.trim(),
      input.notes.trim(),
      new Date().toISOString(),
    ]
  );
  return id;
}

// ---------- Estimates ----------

export function getEstimates(db: Database): Estimate[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT e.*, c.name AS customer_name, c.email AS customer_email
     FROM estimates e
     JOIN customers c ON c.id = e.customer_id
     ORDER BY e.issue_date DESC, e.estimate_number DESC`
  );
  const lineRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT * FROM estimate_lines ORDER BY sort_order ASC`
  );

  const linesMap = new Map<string, DocumentLine[]>();
  for (const l of lineRows) {
    const eid = String(l.estimate_id);
    const arr = linesMap.get(eid) ?? [];
    arr.push({
      id: String(l.id),
      itemId: l.item_id ? String(l.item_id) : null,
      description: String(l.description),
      quantity: Number(l.quantity),
      unitPriceUsdCents: Number(l.unit_price_usd_cents),
      unitPriceZigCents: Number(l.unit_price_zig_cents),
      amountUsdCents: Number(l.amount_usd_cents),
      amountZigCents: Number(l.amount_zig_cents),
      sortOrder: Number(l.sort_order),
    });
    linesMap.set(eid, arr);
  }

  return rows.map((r) => ({
    id: String(r.id),
    estimateNumber: String(r.estimate_number),
    customerId: String(r.customer_id),
    customerName: String(r.customer_name),
    customerEmail: String(r.customer_email ?? ''),
    issueDate: String(r.issue_date),
    validUntil: String(r.valid_until),
    fxRateMicros: Number(r.fx_rate_micros),
    status: String(r.status) as EstimateStatus,
    totalUsdCents: Number(r.total_usd_cents),
    totalZigCents: Number(r.total_zig_cents),
    notes: String(r.notes ?? ''),
    convertedInvoiceId: r.converted_invoice_id ? String(r.converted_invoice_id) : null,
    createdAt: String(r.created_at),
    lines: linesMap.get(String(r.id)) ?? [],
  }));
}

export function saveEstimate(
  db: Database,
  input: {
    id?: string;
    customerId: string;
    issueDate: string;
    validUntil: string;
    fxRateMicros: number;
    status: EstimateStatus;
    notes: string;
    lines: Array<{ itemId: string | null; description: string; quantity: number; unitPriceUsdCents: number }>;
  }
): string {
  if (input.lines.length === 0) {
    throw new Error('Estimate must have at least one line item.');
  }

  const computedLines = input.lines.map((l, idx) => {
    const unitZig = usdCentsToZigCents(l.unitPriceUsdCents, input.fxRateMicros);
    const amtUsd = Math.round(l.quantity * l.unitPriceUsdCents);
    const amtZig = Math.round(l.quantity * unitZig);
    return {
      ...l,
      unitPriceZigCents: unitZig,
      amountUsdCents: amtUsd,
      amountZigCents: amtZig,
      sortOrder: idx,
    };
  });

  const totalUsd = computedLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const totalZig = computedLines.reduce((s, l) => s + l.amountZigCents, 0);

  db.run('BEGIN IMMEDIATE;');
  try {
    let estimateId = input.id;
    if (estimateId) {
      execRun(
        db,
        `UPDATE estimates SET
          customer_id = ?, issue_date = ?, valid_until = ?, fx_rate_micros = ?,
          status = ?, total_usd_cents = ?, total_zig_cents = ?, notes = ?
         WHERE id = ?`,
        [
          input.customerId,
          input.issueDate,
          input.validUntil,
          input.fxRateMicros,
          input.status,
          totalUsd,
          totalZig,
          input.notes,
          estimateId,
        ]
      );
      execRun(db, 'DELETE FROM estimate_lines WHERE estimate_id = ?', [estimateId]);
    } else {
      const settings = getOrganizationSettings(db);
      const docNum = padDocNumber(settings.nextEstimateNum);
      estimateId = newId('est');
      execRun(
        db,
        `INSERT INTO estimates (
          id, estimate_number, customer_id, issue_date, valid_until, fx_rate_micros,
          status, total_usd_cents, total_zig_cents, notes, converted_invoice_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
        [
          estimateId,
          docNum,
          input.customerId,
          input.issueDate,
          input.validUntil,
          input.fxRateMicros,
          input.status,
          totalUsd,
          totalZig,
          input.notes,
          new Date().toISOString(),
        ]
      );
      execRun(
        db,
        'UPDATE organization_settings SET next_estimate_num = next_estimate_num + 1 WHERE id = 1'
      );
    }

    for (const l of computedLines) {
      execRun(
        db,
        `INSERT INTO estimate_lines (
          id, estimate_id, item_id, description, quantity,
          unit_price_usd_cents, unit_price_zig_cents, amount_usd_cents, amount_zig_cents, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId('estl'),
          estimateId,
          l.itemId,
          l.description.trim(),
          l.quantity,
          l.unitPriceUsdCents,
          l.unitPriceZigCents,
          l.amountUsdCents,
          l.amountZigCents,
          l.sortOrder,
        ]
      );
    }

    db.run('COMMIT;');
    return estimateId;
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function convertEstimateToInvoice(db: Database, estimateId: string): string {
  const estimates = getEstimates(db);
  const est = estimates.find((e) => e.id === estimateId);
  if (!est) throw new Error('Estimate not found.');
  if (est.convertedInvoiceId) return est.convertedInvoiceId;

  const issueDate = todayIso();
  const invId = saveInvoice(db, {
    customerId: est.customerId,
    estimateId: est.id,
    issueDate,
    dueDate: issueDate,
    fxRateMicros: est.fxRateMicros,
    postImmediately: true,
    notes: est.notes,
    lines: est.lines.map((l) => ({
      itemId: l.itemId,
      description: l.description,
      quantity: l.quantity,
      unitPriceUsdCents: l.unitPriceUsdCents,
    })),
  });

  execRun(
    db,
    `UPDATE estimates SET status = 'CONVERTED', converted_invoice_id = ? WHERE id = ?`,
    [invId, est.id]
  );

  return invId;
}

// ---------- Invoices & Silent Posting ----------

export function getInvoices(db: Database): Invoice[] {
  const today = todayIso();
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT i.*, c.name AS customer_name, c.email AS customer_email,
            COALESCE(cn.cred_usd, 0) AS cred_usd,
            COALESCE(cn.cred_zig, 0) AS cred_zig
     FROM invoices i
     JOIN customers c ON c.id = i.customer_id
     LEFT JOIN (
       SELECT invoice_id,
              SUM(total_usd_cents) AS cred_usd,
              SUM(total_zig_cents) AS cred_zig
       FROM credit_notes
       GROUP BY invoice_id
     ) cn ON cn.invoice_id = i.id
     ORDER BY i.issue_date DESC, i.invoice_number DESC`
  );
  const lineRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT * FROM invoice_lines ORDER BY sort_order ASC`
  );

  const linesMap = new Map<string, DocumentLine[]>();
  for (const l of lineRows) {
    const iid = String(l.invoice_id);
    const arr = linesMap.get(iid) ?? [];
    arr.push({
      id: String(l.id),
      itemId: l.item_id ? String(l.item_id) : null,
      description: String(l.description),
      quantity: Number(l.quantity),
      unitPriceUsdCents: Number(l.unit_price_usd_cents),
      unitPriceZigCents: Number(l.unit_price_zig_cents),
      amountUsdCents: Number(l.amount_usd_cents),
      amountZigCents: Number(l.amount_zig_cents),
      sortOrder: Number(l.sort_order),
    });
    linesMap.set(iid, arr);
  }

  return rows.map((r) => {
    let status = String(r.status) as InvoiceStatus;
    const dueDate = String(r.due_date);
    const creditedUsd = Number(r.cred_usd ?? 0);
    const creditedZig = Number(r.cred_zig ?? 0);
    const paidUsd = Number(r.paid_usd_cents);
    const totalUsd = Number(r.total_usd_cents);
    if (status !== 'DRAFT' && status !== 'VOID' && paidUsd + creditedUsd >= totalUsd && totalUsd > 0) {
      status = 'PAID';
    } else if ((status === 'SENT' || status === 'PARTIAL') && dueDate < today) {
      status = 'OVERDUE';
    }
    return {
      id: String(r.id),
      invoiceNumber: String(r.invoice_number),
      customerId: String(r.customer_id),
      customerName: String(r.customer_name),
      customerEmail: String(r.customer_email ?? ''),
      estimateId: r.estimate_id ? String(r.estimate_id) : null,
      issueDate: String(r.issue_date),
      dueDate,
      fxRateMicros: Number(r.fx_rate_micros),
      status,
      totalUsdCents: totalUsd,
      totalZigCents: Number(r.total_zig_cents),
      paidUsdCents: paidUsd,
      paidZigCents: Number(r.paid_zig_cents),
      creditedUsdCents: creditedUsd,
      creditedZigCents: creditedZig,
      notes: String(r.notes ?? ''),
      journalEntryId: r.journal_entry_id ? String(r.journal_entry_id) : null,
      createdAt: String(r.created_at),
      lines: linesMap.get(String(r.id)) ?? [],
    };
  });
}

function postInvoiceLedgerAndStock(db: Database, invoiceId: string): string {
  const inv = queryOne<Record<string, unknown>>(db, 'SELECT * FROM invoices WHERE id = ?', [
    invoiceId,
  ]);
  if (!inv) throw new Error('Invoice not found.');
  if (inv.journal_entry_id) return String(inv.journal_entry_id);

  const cust = queryOne<Record<string, unknown>>(
    db,
    'SELECT name FROM customers WHERE id = ?',
    [String(inv.customer_id)]
  );
  const lineRows = queryAll<Record<string, unknown>>(
    db,
    'SELECT * FROM invoice_lines WHERE invoice_id = ? ORDER BY sort_order ASC',
    [invoiceId]
  );

  const fxRateMicros = Number(inv.fx_rate_micros);
  const totalUsd = Number(inv.total_usd_cents);
  const totalZig = Number(inv.total_zig_cents);
  const issueDate = String(inv.issue_date);
  const invNum = String(inv.invoice_number);

  const revenueByAccount = new Map<string, { usd: number; zig: number }>();
  const cogsEntries: Array<{
    itemId: string;
    sku: string;
    qty: number;
    unitCostUsd: number;
    costUsd: number;
    costZig: number;
    cogsAccId: string;
    assetAccId: string;
    desc: string;
  }> = [];

  for (const l of lineRows) {
    let incomeAccId = 'acc_sales';
    const itemId = l.item_id ? String(l.item_id) : null;
    if (itemId) {
      const item = queryOne<Record<string, unknown>>(db, 'SELECT * FROM items WHERE id = ?', [
        itemId,
      ]);
      if (item) {
        incomeAccId = String(item.income_account_id);
        if (String(item.item_type) === 'PRODUCT') {
          const qty = Number(l.quantity);
          const unitCost = Number(item.unit_cost_usd_cents);
          const costUsd = Math.round(qty * unitCost);
          const costZig = usdCentsToZigCents(costUsd, fxRateMicros);
          cogsEntries.push({
            itemId,
            sku: String(item.sku),
            qty,
            unitCostUsd: unitCost,
            costUsd,
            costZig,
            cogsAccId: String(item.cogs_account_id),
            assetAccId: String(item.asset_account_id),
            desc: String(l.description),
          });
        }
      }
    }
    const prev = revenueByAccount.get(incomeAccId) ?? { usd: 0, zig: 0 };
    revenueByAccount.set(incomeAccId, {
      usd: prev.usd + Number(l.amount_usd_cents),
      zig: prev.zig + Number(l.amount_zig_cents),
    });
  }

  const jeLines: JournalLineInput[] = [
    {
      accountId: 'acc_ar',
      debitUsdCents: totalUsd,
      creditUsdCents: 0,
      debitZigCents: totalZig,
      creditZigCents: 0,
      lineMemo: `Receivable: Invoice #${invNum}`,
    },
  ];

  for (const [accId, amt] of revenueByAccount.entries()) {
    jeLines.push({
      accountId: accId,
      debitUsdCents: 0,
      creditUsdCents: amt.usd,
      debitZigCents: 0,
      creditZigCents: amt.zig,
      lineMemo: `Revenue recognized: Invoice #${invNum}`,
    });
  }

  for (const cogs of cogsEntries) {
    if (cogs.costUsd > 0) {
      jeLines.push({
        accountId: cogs.cogsAccId,
        debitUsdCents: cogs.costUsd,
        creditUsdCents: 0,
        debitZigCents: cogs.costZig,
        creditZigCents: 0,
        lineMemo: `COGS (${cogs.sku} × ${cogs.qty})`,
      });
      jeLines.push({
        accountId: cogs.assetAccId,
        debitUsdCents: 0,
        creditUsdCents: cogs.costUsd,
        debitZigCents: 0,
        creditZigCents: cogs.costZig,
        lineMemo: `Inventory deduction (${cogs.sku} × ${cogs.qty})`,
      });
    }
  }

  const jeId = insertBalancedJournalEntry(db, {
    entryDate: issueDate,
    sourceType: 'INVOICE',
    sourceId: invoiceId,
    memo: `Invoice #${invNum} — ${String(cust?.name ?? 'Customer')}`,
    fxRateMicros,
    lines: jeLines,
  });

  // Deduct stock and insert inventory_movements
  for (const cogs of cogsEntries) {
    execRun(db, `UPDATE items SET stock_qty = stock_qty - ? WHERE id = ?`, [
      cogs.qty,
      cogs.itemId,
    ]);
    execRun(
      db,
      `INSERT INTO inventory_movements (
        id, item_id, movement_date, movement_type, qty_delta, unit_cost_usd_cents,
        reference_type, reference_id, memo, journal_entry_id
      ) VALUES (?, ?, ?, 'SALE', ?, ?, 'INVOICE', ?, ?, ?)`,
      [
        newId('mov'),
        cogs.itemId,
        issueDate,
        -cogs.qty,
        cogs.unitCostUsd,
        invoiceId,
        `Invoice #${invNum}: ${cogs.desc.replace(/\n/g, ' ')}`,
        jeId,
      ]
    );
  }

  execRun(
    db,
    `UPDATE invoices SET status = 'SENT', journal_entry_id = ? WHERE id = ?`,
    [jeId, invoiceId]
  );

  return jeId;
}

export function saveInvoice(
  db: Database,
  input: {
    id?: string;
    customerId: string;
    estimateId?: string | null;
    issueDate: string;
    dueDate: string;
    fxRateMicros: number;
    postImmediately: boolean;
    notes: string;
    lines: Array<{ itemId: string | null; description: string; quantity: number; unitPriceUsdCents: number }>;
  }
): string {
  if (input.lines.length === 0) {
    throw new Error('Invoice must have at least one line item.');
  }

  const computedLines = input.lines.map((l, idx) => {
    const unitZig = usdCentsToZigCents(l.unitPriceUsdCents, input.fxRateMicros);
    const amtUsd = Math.round(l.quantity * l.unitPriceUsdCents);
    const amtZig = Math.round(l.quantity * unitZig);
    return {
      ...l,
      unitPriceZigCents: unitZig,
      amountUsdCents: amtUsd,
      amountZigCents: amtZig,
      sortOrder: idx,
    };
  });

  const totalUsd = computedLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const totalZig = computedLines.reduce((s, l) => s + l.amountZigCents, 0);

  db.run('BEGIN IMMEDIATE;');
  try {
    let invoiceId = input.id;
    if (invoiceId) {
      const existing = queryOne<Record<string, unknown>>(
        db,
        'SELECT status, journal_entry_id FROM invoices WHERE id = ?',
        [invoiceId]
      );
      if (!existing) throw new Error('Invoice not found.');
      if (existing.journal_entry_id) {
        throw new Error(
          'Posted invoices are immutable in the General Ledger. Void this invoice to issue a corrected replacement.'
        );
      }

      execRun(
        db,
        `UPDATE invoices SET
          customer_id = ?, issue_date = ?, due_date = ?, fx_rate_micros = ?,
          total_usd_cents = ?, total_zig_cents = ?, notes = ?
         WHERE id = ?`,
        [
          input.customerId,
          input.issueDate,
          input.dueDate,
          input.fxRateMicros,
          totalUsd,
          totalZig,
          input.notes,
          invoiceId,
        ]
      );
      execRun(db, 'DELETE FROM invoice_lines WHERE invoice_id = ?', [invoiceId]);
    } else {
      const settings = getOrganizationSettings(db);
      const invNum = padDocNumber(settings.nextInvoiceNum);
      invoiceId = newId('inv');
      execRun(
        db,
        `INSERT INTO invoices (
          id, invoice_number, customer_id, estimate_id, issue_date, due_date, fx_rate_micros,
          status, total_usd_cents, total_zig_cents, paid_usd_cents, paid_zig_cents,
          notes, journal_entry_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, 0, 0, ?, NULL, ?)`,
        [
          invoiceId,
          invNum,
          input.customerId,
          input.estimateId ?? null,
          input.issueDate,
          input.dueDate,
          input.fxRateMicros,
          totalUsd,
          totalZig,
          input.notes,
          new Date().toISOString(),
        ]
      );
      execRun(
        db,
        'UPDATE organization_settings SET next_invoice_num = next_invoice_num + 1 WHERE id = 1'
      );
    }

    for (const l of computedLines) {
      execRun(
        db,
        `INSERT INTO invoice_lines (
          id, invoice_id, item_id, description, quantity,
          unit_price_usd_cents, unit_price_zig_cents, amount_usd_cents, amount_zig_cents, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId('invl'),
          invoiceId,
          l.itemId,
          l.description.trim(),
          l.quantity,
          l.unitPriceUsdCents,
          l.unitPriceZigCents,
          l.amountUsdCents,
          l.amountZigCents,
          l.sortOrder,
        ]
      );
    }

    if (input.postImmediately) {
      postInvoiceLedgerAndStock(db, invoiceId);
    }

    db.run('COMMIT;');
    return invoiceId;
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function postDraftInvoice(db: Database, invoiceId: string): void {
  db.run('BEGIN IMMEDIATE;');
  try {
    postInvoiceLedgerAndStock(db, invoiceId);
    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function voidInvoice(db: Database, invoiceId: string): void {
  const inv = queryOne<Record<string, unknown>>(db, 'SELECT * FROM invoices WHERE id = ?', [
    invoiceId,
  ]);
  if (!inv) throw new Error('Invoice not found.');
  if (String(inv.status) === 'VOID') return;
  if (Number(inv.paid_usd_cents) > 0) {
    throw new Error('Cannot void an invoice that already has recorded payments.');
  }

  db.run('BEGIN IMMEDIATE;');
  try {
    const jeId = inv.journal_entry_id ? String(inv.journal_entry_id) : null;
    if (jeId) {
      const origLines = queryAll<Record<string, unknown>>(
        db,
        'SELECT * FROM journal_lines WHERE journal_entry_id = ?',
        [jeId]
      );
      const revLines: JournalLineInput[] = origLines.map((l) => ({
        accountId: String(l.account_id),
        debitUsdCents: Number(l.credit_usd_cents),
        creditUsdCents: Number(l.debit_usd_cents),
        debitZigCents: Number(l.credit_zig_cents),
        creditZigCents: Number(l.debit_zig_cents),
        lineMemo: `Void reversal: ${String(l.line_memo ?? '')}`,
      }));

      const revJeId = insertBalancedJournalEntry(db, {
        entryDate: todayIso(),
        sourceType: 'REVERSAL',
        sourceId: invoiceId,
        memo: `Void reversal of Invoice #${String(inv.invoice_number)}`,
        fxRateMicros: Number(inv.fx_rate_micros),
        reversedEntryId: jeId,
        lines: revLines,
      });

      // Return inventory quantities
      const origMovements = queryAll<Record<string, unknown>>(
        db,
        `SELECT * FROM inventory_movements WHERE reference_type = 'INVOICE' AND reference_id = ?`,
        [invoiceId]
      );
      for (const m of origMovements) {
        const restoreQty = Math.abs(Number(m.qty_delta));
        execRun(db, `UPDATE items SET stock_qty = stock_qty + ? WHERE id = ?`, [
          restoreQty,
          String(m.item_id),
        ]);
        execRun(
          db,
          `INSERT INTO inventory_movements (
            id, item_id, movement_date, movement_type, qty_delta, unit_cost_usd_cents,
            reference_type, reference_id, memo, journal_entry_id
          ) VALUES (?, ?, ?, 'VOID_RETURN', ?, ?, 'INVOICE', ?, ?, ?)`,
          [
            newId('mov'),
            String(m.item_id),
            todayIso(),
            restoreQty,
            Number(m.unit_cost_usd_cents),
            invoiceId,
            `Returned from voided Invoice #${String(inv.invoice_number)}`,
            revJeId,
          ]
        );
      }
    }

    execRun(db, `UPDATE invoices SET status = 'VOID' WHERE id = ?`, [invoiceId]);
    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

// ---------- Receipts & Payments ----------

export function getReceipts(db: Database): Receipt[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT r.*, i.invoice_number, i.total_usd_cents AS inv_total_usd, i.paid_usd_cents AS inv_paid_usd,
            c.name AS customer_name, c.email AS customer_email,
            a.name AS deposit_account_name
     FROM receipts r
     JOIN invoices i ON i.id = r.invoice_id
     JOIN customers c ON c.id = r.customer_id
     JOIN accounts a ON a.id = r.deposit_account_id
     ORDER BY r.payment_date DESC, r.receipt_number DESC`
  );

  const invLineRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT * FROM invoice_lines ORDER BY sort_order ASC`
  );
  const invLinesMap = new Map<string, DocumentLine[]>();
  for (const l of invLineRows) {
    const iid = String(l.invoice_id);
    const arr = invLinesMap.get(iid) ?? [];
    arr.push({
      id: String(l.id),
      itemId: l.item_id ? String(l.item_id) : null,
      description: String(l.description),
      quantity: Number(l.quantity),
      unitPriceUsdCents: Number(l.unit_price_usd_cents),
      unitPriceZigCents: Number(l.unit_price_zig_cents),
      amountUsdCents: Number(l.amount_usd_cents),
      amountZigCents: Number(l.amount_zig_cents),
      sortOrder: Number(l.sort_order),
    });
    invLinesMap.set(iid, arr);
  }

  return rows.map((r) => ({
    id: String(r.id),
    receiptNumber: String(r.receipt_number),
    invoiceId: String(r.invoice_id),
    invoiceNumber: String(r.invoice_number),
    customerId: String(r.customer_id),
    customerName: String(r.customer_name),
    customerEmail: String(r.customer_email ?? ''),
    paymentDate: String(r.payment_date),
    paymentMethod: String(r.payment_method) as PaymentMethod,
    depositAccountId: String(r.deposit_account_id),
    depositAccountName: String(r.deposit_account_name),
    fxRateMicros: Number(r.fx_rate_micros),
    amountPaidUsdCents: Number(r.amount_paid_usd_cents),
    amountPaidZigCents: Number(r.amount_paid_zig_cents),
    settledInvoiceUsdCents: Number(r.settled_invoice_usd_cents),
    fxGainLossUsdCents: Number(r.fx_gain_loss_usd_cents),
    notes: String(r.notes ?? ''),
    journalEntryId: r.journal_entry_id ? String(r.journal_entry_id) : null,
    createdAt: String(r.created_at),
    invoiceLines: invLinesMap.get(String(r.invoice_id)) ?? [],
    invoiceTotalUsdCents: Number(r.inv_total_usd),
    invoicePaidUsdCents: Number(r.inv_paid_usd),
  }));
}

export function recordInvoicePayment(
  db: Database,
  input: {
    invoiceId: string;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    fxRateMicros: number;
    amountPaidCents: number; // in USD cents if USD_CASH, in ZiG cents if ZIG_BANK
    settleFullRemaining?: boolean;
    notes: string;
  }
): string {
  const inv = queryOne<Record<string, unknown>>(db, 'SELECT * FROM invoices WHERE id = ?', [
    input.invoiceId,
  ]);
  if (!inv) throw new Error('Invoice not found.');
  if (String(inv.status) === 'VOID' || String(inv.status) === 'DRAFT') {
    throw new Error('Post the invoice before recording a payment.');
  }

  const alreadyCreditedUsd = Number(
    queryOne<{ s: number }>(
      db,
      'SELECT COALESCE(SUM(total_usd_cents), 0) AS s FROM credit_notes WHERE invoice_id = ?',
      [input.invoiceId]
    )?.s ?? 0
  );
  const remainingUsd = Number(inv.total_usd_cents) - Number(inv.paid_usd_cents) - alreadyCreditedUsd;
  if (remainingUsd <= 0) {
    throw new Error('Invoice is already settled in full.');
  }
  if (input.amountPaidCents <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  const invFxMicros = Number(inv.fx_rate_micros);
  const depositAccId = input.paymentMethod === 'USD_CASH' ? 'acc_cash_usd' : 'acc_bank_zig';

  let cashDebitUsd = 0;
  let cashDebitZig = 0;
  let settledArUsd = 0;
  let settledArZig = 0;

  if (input.paymentMethod === 'USD_CASH') {
    cashDebitUsd = Math.min(input.amountPaidCents, remainingUsd);
    cashDebitZig = usdCentsToZigCents(cashDebitUsd, input.fxRateMicros);
    settledArUsd = cashDebitUsd;
    settledArZig = usdCentsToZigCents(settledArUsd, invFxMicros);
  } else {
    cashDebitZig = input.amountPaidCents;
    cashDebitUsd = zigCentsToUsdCents(cashDebitZig, input.fxRateMicros);
    if (input.settleFullRemaining) {
      settledArUsd = remainingUsd;
    } else {
      settledArUsd = Math.min(cashDebitUsd, remainingUsd);
    }
    settledArZig = usdCentsToZigCents(settledArUsd, invFxMicros);
  }

  const fxDiffUsd = cashDebitUsd - settledArUsd; // positive = FX gain, negative = FX loss
  const fxDiffZig = cashDebitZig - settledArZig;

  db.run('BEGIN IMMEDIATE;');
  try {
    const settings = getOrganizationSettings(db);
    const receiptNum = padDocNumber(settings.nextReceiptNum);
    const receiptId = newId('rcpt');

    const jeLines: JournalLineInput[] = [
      {
        accountId: depositAccId,
        debitUsdCents: cashDebitUsd,
        creditUsdCents: 0,
        debitZigCents: cashDebitZig,
        creditZigCents: 0,
        lineMemo: `Receipt #${receiptNum} (${input.paymentMethod === 'USD_CASH' ? 'USD Cash' : 'TN Cybertech ZiG'})`,
      },
      {
        accountId: 'acc_ar',
        debitUsdCents: 0,
        creditUsdCents: settledArUsd,
        debitZigCents: 0,
        creditZigCents: settledArZig,
        lineMemo: `Settlement of Invoice #${String(inv.invoice_number)}`,
      },
    ];

    if (fxDiffUsd !== 0 || fxDiffZig !== 0) {
      jeLines.push({
        accountId: 'acc_fx',
        debitUsdCents: fxDiffUsd < 0 ? Math.abs(fxDiffUsd) : 0,
        creditUsdCents: fxDiffUsd > 0 ? fxDiffUsd : 0,
        debitZigCents: fxDiffZig < 0 ? Math.abs(fxDiffZig) : 0,
        creditZigCents: fxDiffZig > 0 ? fxDiffZig : 0,
        lineMemo: 'Realized FX gain/loss on settlement',
      });
    }

    const jeId = insertBalancedJournalEntry(db, {
      entryDate: input.paymentDate,
      sourceType: 'RECEIPT',
      sourceId: receiptId,
      memo: `Receipt #${receiptNum} for Invoice #${String(inv.invoice_number)}`,
      fxRateMicros: input.fxRateMicros,
      reconciled: true,
      lines: jeLines,
    });

    execRun(
      db,
      `INSERT INTO receipts (
        id, receipt_number, invoice_id, customer_id, payment_date, payment_method,
        deposit_account_id, fx_rate_micros, amount_paid_usd_cents, amount_paid_zig_cents,
        settled_invoice_usd_cents, fx_gain_loss_usd_cents, notes, journal_entry_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        receiptId,
        receiptNum,
        input.invoiceId,
        String(inv.customer_id),
        input.paymentDate,
        input.paymentMethod,
        depositAccId,
        input.fxRateMicros,
        cashDebitUsd,
        cashDebitZig,
        settledArUsd,
        fxDiffUsd,
        input.notes,
        jeId,
        new Date().toISOString(),
      ]
    );

    const newPaidUsd = Number(inv.paid_usd_cents) + settledArUsd;
    const newPaidZig = Number(inv.paid_zig_cents) + cashDebitZig;
    const nextStatus: InvoiceStatus =
      newPaidUsd + alreadyCreditedUsd >= Number(inv.total_usd_cents) ? 'PAID' : 'PARTIAL';

    execRun(
      db,
      `UPDATE invoices SET paid_usd_cents = ?, paid_zig_cents = ?, status = ? WHERE id = ?`,
      [newPaidUsd, newPaidZig, nextStatus, input.invoiceId]
    );

    execRun(
      db,
      'UPDATE organization_settings SET next_receipt_num = next_receipt_num + 1 WHERE id = 1'
    );

    db.run('COMMIT;');
    return receiptId;
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

// ---------- Credit Notes & Sales Returns ----------

export function getCreditNotes(db: Database): CreditNote[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT cn.*, i.invoice_number, c.name AS customer_name, c.email AS customer_email
     FROM credit_notes cn
     JOIN invoices i ON i.id = cn.invoice_id
     JOIN customers c ON c.id = cn.customer_id
     ORDER BY cn.issue_date DESC, cn.credit_note_number DESC`
  );
  const lineRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT * FROM credit_note_lines ORDER BY sort_order ASC`
  );
  const linesMap = new Map<string, CreditNoteLine[]>();
  for (const l of lineRows) {
    const cid = String(l.credit_note_id);
    const arr = linesMap.get(cid) ?? [];
    arr.push({
      id: String(l.id),
      itemId: l.item_id ? String(l.item_id) : null,
      description: String(l.description),
      quantity: Number(l.quantity),
      unitPriceUsdCents: Number(l.unit_price_usd_cents),
      unitPriceZigCents: Number(l.unit_price_zig_cents),
      amountUsdCents: Number(l.amount_usd_cents),
      amountZigCents: Number(l.amount_zig_cents),
      restocked: Number(l.restocked) === 1,
      sortOrder: Number(l.sort_order),
    });
    linesMap.set(cid, arr);
  }

  return rows.map((r) => ({
    id: String(r.id),
    creditNoteNumber: String(r.credit_note_number),
    invoiceId: String(r.invoice_id),
    invoiceNumber: String(r.invoice_number),
    customerId: String(r.customer_id),
    customerName: String(r.customer_name),
    customerEmail: String(r.customer_email ?? ''),
    issueDate: String(r.issue_date),
    fxRateMicros: Number(r.fx_rate_micros),
    reason: String(r.reason ?? ''),
    restockItems: Number(r.restock_items) === 1,
    totalUsdCents: Number(r.total_usd_cents),
    totalZigCents: Number(r.total_zig_cents),
    journalEntryId: r.journal_entry_id ? String(r.journal_entry_id) : null,
    createdAt: String(r.created_at),
    lines: linesMap.get(String(r.id)) ?? [],
  }));
}

export function createCreditNote(
  db: Database,
  input: {
    invoiceId: string;
    issueDate: string;
    reason: string;
    restockItems: boolean;
    lines: Array<{
      itemId: string | null;
      description: string;
      quantity: number;
      unitPriceUsdCents: number;
    }>;
  }
): string {
  if (input.lines.length === 0) {
    throw new Error('Credit note must include at least one returned or credited item.');
  }

  const inv = queryOne<Record<string, unknown>>(db, 'SELECT * FROM invoices WHERE id = ?', [
    input.invoiceId,
  ]);
  if (!inv) throw new Error('Invoice not found.');
  if (String(inv.status) === 'DRAFT' || String(inv.status) === 'VOID') {
    throw new Error('Credit notes can only be issued against posted invoices.');
  }

  const alreadyCreditedUsd = Number(
    queryOne<{ s: number }>(
      db,
      'SELECT COALESCE(SUM(total_usd_cents), 0) AS s FROM credit_notes WHERE invoice_id = ?',
      [input.invoiceId]
    )?.s ?? 0
  );
  const remainingUsd = Number(inv.total_usd_cents) - Number(inv.paid_usd_cents) - alreadyCreditedUsd;
  if (remainingUsd <= 0) {
    throw new Error('This invoice has no remaining unpaid balance to credit.');
  }

  const fxRateMicros = Number(inv.fx_rate_micros);
  const computedLines = input.lines.map((l, idx) => {
    const unitZig = usdCentsToZigCents(l.unitPriceUsdCents, fxRateMicros);
    const amtUsd = Math.round(l.quantity * l.unitPriceUsdCents);
    const amtZig = Math.round(l.quantity * unitZig);
    return {
      ...l,
      unitPriceZigCents: unitZig,
      amountUsdCents: amtUsd,
      amountZigCents: amtZig,
      sortOrder: idx,
    };
  });

  const totalUsd = computedLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const totalZig = computedLines.reduce((s, l) => s + l.amountZigCents, 0);
  if (totalUsd <= 0) {
    throw new Error('Credit note total must be greater than zero.');
  }
  if (totalUsd > remainingUsd) {
    throw new Error(
      `Credit note total ($${(totalUsd / 100).toFixed(2)}) exceeds the remaining unpaid balance ($${(remainingUsd / 100).toFixed(2)}).`
    );
  }

  const cust = queryOne<Record<string, unknown>>(db, 'SELECT name FROM customers WHERE id = ?', [
    String(inv.customer_id),
  ]);

  db.run('BEGIN IMMEDIATE;');
  try {
    const settingsRow = queryOne<Record<string, unknown>>(
      db,
      'SELECT COALESCE(next_credit_note_num, 1) AS next_cn FROM organization_settings WHERE id = 1'
    );
    const nextCnNum = Number(settingsRow?.next_cn ?? 1);
    const cnNum = `CN-${padDocNumber(nextCnNum)}`;
    const cnId = newId('cn');

    const revenueReverseByAccount = new Map<string, { usd: number; zig: number }>();
    const restockEntries: Array<{
      itemId: string;
      sku: string;
      qty: number;
      unitCostUsd: number;
      costUsd: number;
      costZig: number;
      cogsAccId: string;
      assetAccId: string;
      desc: string;
      lineIdx: number;
    }> = [];

    computedLines.forEach((l, idx) => {
      let incomeAccId = 'acc_sales';
      if (l.itemId) {
        const item = queryOne<Record<string, unknown>>(db, 'SELECT * FROM items WHERE id = ?', [
          l.itemId,
        ]);
        if (item) {
          incomeAccId = String(item.income_account_id);
          if (input.restockItems && String(item.item_type) === 'PRODUCT') {
            const unitCost = Number(item.unit_cost_usd_cents);
            const costUsd = Math.round(l.quantity * unitCost);
            const costZig = usdCentsToZigCents(costUsd, fxRateMicros);
            restockEntries.push({
              itemId: l.itemId,
              sku: String(item.sku),
              qty: l.quantity,
              unitCostUsd: unitCost,
              costUsd,
              costZig,
              cogsAccId: String(item.cogs_account_id),
              assetAccId: String(item.asset_account_id),
              desc: l.description,
              lineIdx: idx,
            });
          }
        }
      }
      const prev = revenueReverseByAccount.get(incomeAccId) ?? { usd: 0, zig: 0 };
      revenueReverseByAccount.set(incomeAccId, {
        usd: prev.usd + l.amountUsdCents,
        zig: prev.zig + l.amountZigCents,
      });
    });

    const jeLines: JournalLineInput[] = [];
    for (const [accId, amt] of revenueReverseByAccount.entries()) {
      jeLines.push({
        accountId: accId,
        debitUsdCents: amt.usd,
        creditUsdCents: 0,
        debitZigCents: amt.zig,
        creditZigCents: 0,
        lineMemo: `Sales return / allowance (${cnNum})`,
      });
    }
    jeLines.push({
      accountId: 'acc_ar',
      debitUsdCents: 0,
      creditUsdCents: totalUsd,
      debitZigCents: 0,
      creditZigCents: totalZig,
      lineMemo: `AR credit applied to Invoice #${String(inv.invoice_number)}`,
    });

    for (const rs of restockEntries) {
      if (rs.costUsd > 0) {
        jeLines.push({
          accountId: rs.assetAccId,
          debitUsdCents: rs.costUsd,
          creditUsdCents: 0,
          debitZigCents: rs.costZig,
          creditZigCents: 0,
          lineMemo: `Returned inventory (${rs.sku} × ${rs.qty})`,
        });
        jeLines.push({
          accountId: rs.cogsAccId,
          debitUsdCents: 0,
          creditUsdCents: rs.costUsd,
          debitZigCents: 0,
          creditZigCents: rs.costZig,
          lineMemo: `COGS reversal on sales return (${rs.sku} × ${rs.qty})`,
        });
      }
    }

    const jeId = insertBalancedJournalEntry(db, {
      entryDate: input.issueDate,
      sourceType: 'REVERSAL',
      sourceId: cnId,
      memo: `Credit Note ${cnNum} for Invoice #${String(inv.invoice_number)} — ${String(cust?.name ?? 'Customer')}`,
      fxRateMicros,
      reversedEntryId: inv.journal_entry_id ? String(inv.journal_entry_id) : null,
      lines: jeLines,
    });

    execRun(
      db,
      `INSERT INTO credit_notes (
        id, credit_note_number, invoice_id, customer_id, issue_date, fx_rate_micros,
        reason, restock_items, total_usd_cents, total_zig_cents, journal_entry_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cnId,
        cnNum,
        input.invoiceId,
        String(inv.customer_id),
        input.issueDate,
        fxRateMicros,
        input.reason.trim(),
        input.restockItems ? 1 : 0,
        totalUsd,
        totalZig,
        jeId,
        new Date().toISOString(),
      ]
    );

    const restockIdxSet = new Set(restockEntries.map((r) => r.lineIdx));
    computedLines.forEach((l, idx) => {
      execRun(
        db,
        `INSERT INTO credit_note_lines (
          id, credit_note_id, item_id, description, quantity,
          unit_price_usd_cents, unit_price_zig_cents, amount_usd_cents, amount_zig_cents,
          restocked, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId('cnl'),
          cnId,
          l.itemId,
          l.description.trim(),
          l.quantity,
          l.unitPriceUsdCents,
          l.unitPriceZigCents,
          l.amountUsdCents,
          l.amountZigCents,
          restockIdxSet.has(idx) ? 1 : 0,
          l.sortOrder,
        ]
      );
    });

    for (const rs of restockEntries) {
      execRun(db, `UPDATE items SET stock_qty = stock_qty + ? WHERE id = ?`, [rs.qty, rs.itemId]);
      execRun(
        db,
        `INSERT INTO inventory_movements (
          id, item_id, movement_date, movement_type, qty_delta, unit_cost_usd_cents,
          reference_type, reference_id, memo, journal_entry_id
        ) VALUES (?, ?, ?, 'VOID_RETURN', ?, ?, 'CREDIT_NOTE', ?, ?, ?)`,
        [
          newId('mov'),
          rs.itemId,
          input.issueDate,
          rs.qty,
          rs.unitCostUsd,
          cnId,
          `Credit Note ${cnNum}: ${rs.desc.replace(/\n/g, ' ')}`,
          jeId,
        ]
      );
    }

    const totalSettledUsd = Number(inv.paid_usd_cents) + alreadyCreditedUsd + totalUsd;
    const nextStatus: InvoiceStatus =
      totalSettledUsd >= Number(inv.total_usd_cents) ? 'PAID' : 'PARTIAL';
    execRun(db, `UPDATE invoices SET status = ? WHERE id = ?`, [nextStatus, input.invoiceId]);
    execRun(
      db,
      `UPDATE organization_settings SET next_credit_note_num = COALESCE(next_credit_note_num, 1) + 1 WHERE id = 1`
    );

    db.run('COMMIT;');
    return cnId;
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

// ---------- Expenses & Bills ----------

export function getExpenses(db: Database): Expense[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT e.*, v.name AS vendor_name,
            ca.name AS category_account_name,
            pa.name AS payment_account_name
     FROM expenses e
     LEFT JOIN vendors v ON v.id = e.vendor_id
     JOIN accounts ca ON ca.id = e.category_account_id
     JOIN accounts pa ON pa.id = e.payment_account_id
     ORDER BY e.expense_date DESC, e.created_at DESC`
  );
  return rows.map((r) => ({
    id: String(r.id),
    vendorId: r.vendor_id ? String(r.vendor_id) : null,
    vendorName: r.vendor_name ? String(r.vendor_name) : 'Direct Purchase',
    expenseDate: String(r.expense_date),
    categoryAccountId: String(r.category_account_id),
    categoryAccountName: String(r.category_account_name),
    paymentAccountId: String(r.payment_account_id),
    paymentAccountName: String(r.payment_account_name),
    currencyCode: String(r.currency_code) as 'USD' | 'ZIG',
    fxRateMicros: Number(r.fx_rate_micros),
    amountUsdCents: Number(r.amount_usd_cents),
    amountZigCents: Number(r.amount_zig_cents),
    status: String(r.status) as 'PAID' | 'UNPAID',
    reference: String(r.reference ?? ''),
    description: String(r.description),
    journalEntryId: r.journal_entry_id ? String(r.journal_entry_id) : null,
    createdAt: String(r.created_at),
  }));
}

export function recordExpense(
  db: Database,
  input: {
    vendorId: string | null;
    expenseDate: string;
    categoryAccountId: string;
    paymentAccountId: string; // acc_cash_usd, acc_bank_zig, or acc_ap
    currencyCode: 'USD' | 'ZIG';
    fxRateMicros: number;
    amountCents: number; // in currencyCode
    reference: string;
    description: string;
  }
): string {
  if (input.amountCents <= 0) {
    throw new Error('Expense amount must be greater than zero.');
  }

  const usdCents =
    input.currencyCode === 'USD'
      ? input.amountCents
      : zigCentsToUsdCents(input.amountCents, input.fxRateMicros);
  const zigCents =
    input.currencyCode === 'ZIG'
      ? input.amountCents
      : usdCentsToZigCents(input.amountCents, input.fxRateMicros);

  const isPaid = input.paymentAccountId !== 'acc_ap';
  const status = isPaid ? 'PAID' : 'UNPAID';

  db.run('BEGIN IMMEDIATE;');
  try {
    const expId = newId('exp');
    const jeId = insertBalancedJournalEntry(db, {
      entryDate: input.expenseDate,
      sourceType: 'EXPENSE',
      sourceId: expId,
      memo: input.description.trim(),
      fxRateMicros: input.fxRateMicros,
      reconciled: isPaid,
      lines: [
        {
          accountId: input.categoryAccountId,
          debitUsdCents: usdCents,
          creditUsdCents: 0,
          debitZigCents: zigCents,
          creditZigCents: 0,
          lineMemo: input.description.trim(),
        },
        {
          accountId: input.paymentAccountId,
          debitUsdCents: 0,
          creditUsdCents: usdCents,
          debitZigCents: 0,
          creditZigCents: zigCents,
          lineMemo: isPaid ? 'Direct expense settlement' : 'Vendor bill payable (AP)',
        },
      ],
    });

    execRun(
      db,
      `INSERT INTO expenses (
        id, vendor_id, expense_date, category_account_id, payment_account_id,
        currency_code, fx_rate_micros, amount_usd_cents, amount_zig_cents,
        status, reference, description, journal_entry_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        expId,
        input.vendorId,
        input.expenseDate,
        input.categoryAccountId,
        input.paymentAccountId,
        input.currencyCode,
        input.fxRateMicros,
        usdCents,
        zigCents,
        status,
        input.reference.trim(),
        input.description.trim(),
        jeId,
        new Date().toISOString(),
      ]
    );

    db.run('COMMIT;');
    return expId;
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function markBillPaid(
  db: Database,
  expenseId: string,
  paymentAccountId: string,
  paymentDate: string
): void {
  const exp = queryOne<Record<string, unknown>>(db, 'SELECT * FROM expenses WHERE id = ?', [
    expenseId,
  ]);
  if (!exp) throw new Error('Bill not found.');
  if (String(exp.status) === 'PAID') return;

  const usdCents = Number(exp.amount_usd_cents);
  const zigCents = Number(exp.amount_zig_cents);
  const fxRate = Number(exp.fx_rate_micros);

  db.run('BEGIN IMMEDIATE;');
  try {
    insertBalancedJournalEntry(db, {
      entryDate: paymentDate,
      sourceType: 'BILL_PAYMENT',
      sourceId: expenseId,
      memo: `Bill payment: ${String(exp.description)}`,
      fxRateMicros: fxRate,
      reconciled: true,
      lines: [
        {
          accountId: 'acc_ap',
          debitUsdCents: usdCents,
          creditUsdCents: 0,
          debitZigCents: zigCents,
          creditZigCents: 0,
          lineMemo: 'Clear Accounts Payable',
        },
        {
          accountId: paymentAccountId,
          debitUsdCents: 0,
          creditUsdCents: usdCents,
          debitZigCents: 0,
          creditZigCents: zigCents,
          lineMemo: 'Vendor payment',
        },
      ],
    });

    execRun(
      db,
      `UPDATE expenses SET status = 'PAID', payment_account_id = ? WHERE id = ?`,
      [paymentAccountId, expenseId]
    );

    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

// ---------- Financial Reports ----------

export function getProfitAndLoss(
  db: Database,
  startDate: string,
  endDate: string,
  basis: 'ACCRUAL' | 'CASH'
): ProfitAndLossReport {
  if (basis === 'CASH') {
    // Cash-basis dynamically sums settled receipts as income and paid expenses/bill payments as expenses
    const cashReceipts = queryAll<Record<string, unknown>>(
      db,
      `SELECT COALESCE(SUM(amount_paid_usd_cents), 0) AS usd, COALESCE(SUM(amount_paid_zig_cents), 0) AS zig
       FROM receipts WHERE payment_date BETWEEN ? AND ?`,
      [startDate, endDate]
    );
    const cashExpRows = queryAll<Record<string, unknown>>(
      db,
      `SELECT a.id, a.code, a.name, a.type,
              COALESCE(SUM(jl.debit_usd_cents - jl.credit_usd_cents), 0) AS usd,
              COALESCE(SUM(jl.debit_zig_cents - jl.credit_zig_cents), 0) AS zig
       FROM journal_lines jl
       JOIN journal_entries je ON je.id = jl.journal_entry_id
       JOIN accounts a ON a.id = jl.account_id
       WHERE je.entry_date BETWEEN ? AND ?
         AND a.type IN ('EXPENSE','COGS')
         AND je.source_type IN ('EXPENSE','INVENTORY_RESTOCK')
       GROUP BY a.id
       ORDER BY a.code ASC`,
      [startDate, endDate]
    );

    const incUsd = Number(cashReceipts[0]?.usd ?? 0);
    const incZig = Number(cashReceipts[0]?.zig ?? 0);
    const incomeLines: ReportLine[] =
      incUsd > 0 || incZig > 0
        ? [
            {
              accountId: 'acc_sales',
              code: '4000',
              name: 'Cash Receipts Collected',
              type: 'INCOME',
              amountUsdCents: incUsd,
              amountZigCents: incZig,
            },
          ]
        : [];
    const expenseLines: ReportLine[] = cashExpRows
      .filter((r) => Number(r.usd) !== 0 || Number(r.zig) !== 0)
      .map((r) => ({
        accountId: String(r.id),
        code: String(r.code),
        name: String(r.name),
        type: String(r.type) as AccountType,
        amountUsdCents: Number(r.usd),
        amountZigCents: Number(r.zig),
      }));
    const totExpUsd = expenseLines.reduce((s, l) => s + l.amountUsdCents, 0);
    const totExpZig = expenseLines.reduce((s, l) => s + l.amountZigCents, 0);

    return {
      startDate,
      endDate,
      basis,
      incomeLines,
      cogsLines: [],
      expenseLines,
      fxLines: [],
      totalIncomeUsdCents: incUsd,
      totalCogsUsdCents: 0,
      grossProfitUsdCents: incUsd,
      totalExpensesUsdCents: totExpUsd,
      netFxUsdCents: 0,
      netProfitUsdCents: incUsd - totExpUsd,
      totalIncomeZigCents: incZig,
      totalCogsZigCents: 0,
      grossProfitZigCents: incZig,
      totalExpensesZigCents: totExpZig,
      netFxZigCents: 0,
      netProfitZigCents: incZig - totExpZig,
    };
  }

  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT a.id, a.code, a.name, a.type, a.normal_balance,
            COALESCE(SUM(jl.debit_usd_cents), 0) AS deb_usd,
            COALESCE(SUM(jl.credit_usd_cents), 0) AS cred_usd,
            COALESCE(SUM(jl.debit_zig_cents), 0) AS deb_zig,
            COALESCE(SUM(jl.credit_zig_cents), 0) AS cred_zig
     FROM accounts a
     LEFT JOIN journal_lines jl ON jl.account_id = a.id
     LEFT JOIN journal_entries je ON je.id = jl.journal_entry_id
     WHERE a.type IN ('INCOME','COGS','EXPENSE','FX')
       AND (je.id IS NULL OR (je.entry_date BETWEEN ? AND ?))
     GROUP BY a.id
     ORDER BY a.code ASC`,
    [startDate, endDate]
  );

  const incomeLines: ReportLine[] = [];
  const cogsLines: ReportLine[] = [];
  const expenseLines: ReportLine[] = [];
  const fxLines: ReportLine[] = [];

  for (const r of rows) {
    const type = String(r.type) as AccountType;
    const normal = String(r.normal_balance) as NormalBalance;
    const usd =
      normal === 'CREDIT'
        ? Number(r.cred_usd) - Number(r.deb_usd)
        : Number(r.deb_usd) - Number(r.cred_usd);
    const zig =
      normal === 'CREDIT'
        ? Number(r.cred_zig) - Number(r.deb_zig)
        : Number(r.deb_zig) - Number(r.cred_zig);
    if (usd === 0 && zig === 0) continue;

    const line: ReportLine = {
      accountId: String(r.id),
      code: String(r.code),
      name: String(r.name),
      type,
      amountUsdCents: usd,
      amountZigCents: zig,
    };
    if (type === 'INCOME') incomeLines.push(line);
    else if (type === 'COGS') cogsLines.push(line);
    else if (type === 'EXPENSE') expenseLines.push(line);
    else if (type === 'FX') fxLines.push(line);
  }

  const totalIncomeUsd = incomeLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const totalCogsUsd = cogsLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const totalExpUsd = expenseLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const netFxUsd = fxLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const grossUsd = totalIncomeUsd - totalCogsUsd;

  const totalIncomeZig = incomeLines.reduce((s, l) => s + l.amountZigCents, 0);
  const totalCogsZig = cogsLines.reduce((s, l) => s + l.amountZigCents, 0);
  const totalExpZig = expenseLines.reduce((s, l) => s + l.amountZigCents, 0);
  const netFxZig = fxLines.reduce((s, l) => s + l.amountZigCents, 0);
  const grossZig = totalIncomeZig - totalCogsZig;

  return {
    startDate,
    endDate,
    basis,
    incomeLines,
    cogsLines,
    expenseLines,
    fxLines,
    totalIncomeUsdCents: totalIncomeUsd,
    totalCogsUsdCents: totalCogsUsd,
    grossProfitUsdCents: grossUsd,
    totalExpensesUsdCents: totalExpUsd,
    netFxUsdCents: netFxUsd,
    netProfitUsdCents: grossUsd - totalExpUsd + netFxUsd,
    totalIncomeZigCents: totalIncomeZig,
    totalCogsZigCents: totalCogsZig,
    grossProfitZigCents: grossZig,
    totalExpensesZigCents: totalExpZig,
    netFxZigCents: netFxZig,
    netProfitZigCents: grossZig - totalExpZig + netFxZig,
  };
}

export function getBalanceSheet(db: Database, asOfDate: string): BalanceSheetReport {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT a.id, a.code, a.name, a.type, a.normal_balance,
            COALESCE(SUM(jl.debit_usd_cents), 0) AS deb_usd,
            COALESCE(SUM(jl.credit_usd_cents), 0) AS cred_usd,
            COALESCE(SUM(jl.debit_zig_cents), 0) AS deb_zig,
            COALESCE(SUM(jl.credit_zig_cents), 0) AS cred_zig
     FROM accounts a
     LEFT JOIN journal_lines jl ON jl.account_id = a.id
     LEFT JOIN journal_entries je ON je.id = jl.journal_entry_id
     WHERE je.id IS NULL OR je.entry_date <= ?
     GROUP BY a.id
     ORDER BY a.code ASC`,
    [asOfDate]
  );

  const assetLines: ReportLine[] = [];
  const liabilityLines: ReportLine[] = [];
  const equityLines: ReportLine[] = [];

  let netIncomeUsd = 0;
  let netIncomeZig = 0;

  for (const r of rows) {
    const type = String(r.type) as AccountType;
    const normal = String(r.normal_balance) as NormalBalance;
    const usd =
      normal === 'CREDIT'
        ? Number(r.cred_usd) - Number(r.deb_usd)
        : Number(r.deb_usd) - Number(r.cred_usd);
    const zig =
      normal === 'CREDIT'
        ? Number(r.cred_zig) - Number(r.deb_zig)
        : Number(r.deb_zig) - Number(r.cred_zig);

    if (type === 'INCOME' || type === 'FX') {
      netIncomeUsd += usd;
      netIncomeZig += zig;
      continue;
    }
    if (type === 'COGS' || type === 'EXPENSE') {
      netIncomeUsd -= usd;
      netIncomeZig -= zig;
      continue;
    }

    if (usd === 0 && zig === 0) continue;

    const line: ReportLine = {
      accountId: String(r.id),
      code: String(r.code),
      name: String(r.name),
      type,
      amountUsdCents: usd,
      amountZigCents: zig,
    };

    if (type === 'ASSET') assetLines.push(line);
    else if (type === 'LIABILITY') liabilityLines.push(line);
    else if (type === 'EQUITY') equityLines.push(line);
  }

  const totalAssetsUsd = assetLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const totalLiabUsd = liabilityLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const totalEqUsd = equityLines.reduce((s, l) => s + l.amountUsdCents, 0) + netIncomeUsd;

  const totalAssetsZig = assetLines.reduce((s, l) => s + l.amountZigCents, 0);
  const totalLiabZig = liabilityLines.reduce((s, l) => s + l.amountZigCents, 0);
  const totalEqZig = equityLines.reduce((s, l) => s + l.amountZigCents, 0) + netIncomeZig;

  return {
    asOfDate,
    assetLines,
    liabilityLines,
    equityLines,
    netIncomeUsdCents: netIncomeUsd,
    netIncomeZigCents: netIncomeZig,
    totalAssetsUsdCents: totalAssetsUsd,
    totalLiabilitiesUsdCents: totalLiabUsd,
    totalEquityUsdCents: totalEqUsd,
    totalAssetsZigCents: totalAssetsZig,
    totalLiabilitiesZigCents: totalLiabZig,
    totalEquityZigCents: totalEqZig,
  };
}

export function getTrialBalance(db: Database, asOfDate: string): TrialBalanceRow[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT a.id, a.code, a.name, a.type,
            COALESCE(SUM(jl.debit_usd_cents), 0) AS deb_usd,
            COALESCE(SUM(jl.credit_usd_cents), 0) AS cred_usd,
            COALESCE(SUM(jl.debit_zig_cents), 0) AS deb_zig,
            COALESCE(SUM(jl.credit_zig_cents), 0) AS cred_zig
     FROM accounts a
     LEFT JOIN journal_lines jl ON jl.account_id = a.id
     LEFT JOIN journal_entries je ON je.id = jl.journal_entry_id
     WHERE je.id IS NULL OR je.entry_date <= ?
     GROUP BY a.id
     ORDER BY a.code ASC`,
    [asOfDate]
  );

  return rows
    .filter(
      (r) =>
        Number(r.deb_usd) !== 0 ||
        Number(r.cred_usd) !== 0 ||
        Number(r.deb_zig) !== 0 ||
        Number(r.cred_zig) !== 0
    )
    .map((r) => {
      const netUsd = Number(r.deb_usd) - Number(r.cred_usd);
      const netZig = Number(r.deb_zig) - Number(r.cred_zig);
      return {
        accountId: String(r.id),
        code: String(r.code),
        name: String(r.name),
        type: String(r.type) as AccountType,
        debitUsdCents: netUsd > 0 ? netUsd : 0,
        creditUsdCents: netUsd < 0 ? Math.abs(netUsd) : 0,
        debitZigCents: netZig > 0 ? netZig : 0,
        creditZigCents: netZig < 0 ? Math.abs(netZig) : 0,
      };
    });
}

export function getCashFlowReport(
  db: Database,
  startDate: string,
  endDate: string
): CashFlowReport {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT je.entry_date, je.memo, je.source_type, a.name AS account_name,
            jl.debit_usd_cents, jl.credit_usd_cents, jl.debit_zig_cents, jl.credit_zig_cents
     FROM journal_lines jl
     JOIN journal_entries je ON je.id = jl.journal_entry_id
     JOIN accounts a ON a.id = jl.account_id
     WHERE a.id IN ('acc_cash_usd','acc_bank_zig')
       AND je.entry_date BETWEEN ? AND ?
       AND je.source_type != 'OPENING'
     ORDER BY je.entry_date DESC, je.entry_number DESC`,
    [startDate, endDate]
  );

  let inUsd = 0;
  let outUsd = 0;
  let inZig = 0;
  let outZig = 0;

  const movements = rows.map((r) => {
    const du = Number(r.debit_usd_cents);
    const cu = Number(r.credit_usd_cents);
    const dz = Number(r.debit_zig_cents);
    const cz = Number(r.credit_zig_cents);
    inUsd += du;
    outUsd += cu;
    inZig += dz;
    outZig += cz;
    return {
      date: String(r.entry_date),
      accountName: String(r.account_name),
      memo: String(r.memo),
      sourceType: String(r.source_type) as JournalSourceType,
      inflowUsdCents: du,
      outflowUsdCents: cu,
      inflowZigCents: dz,
      outflowZigCents: cz,
    };
  });

  const cashAccs = getAccountsWithBalances(db);
  const usdCash = cashAccs.find((a) => a.id === 'acc_cash_usd')?.balanceUsdCents ?? 0;
  const zigBank = cashAccs.find((a) => a.id === 'acc_bank_zig')?.balanceZigCents ?? 0;

  return {
    startDate,
    endDate,
    cashInflowsUsdCents: inUsd,
    cashOutflowsUsdCents: outUsd,
    netCashFlowUsdCents: inUsd - outUsd,
    cashInflowsZigCents: inZig,
    cashOutflowsZigCents: outZig,
    netCashFlowZigCents: inZig - outZig,
    usdCashEndingCents: usdCash,
    zigBankEndingCents: zigBank,
    movements,
  };
}

// ---------- Customer Statements & AR/AP Aging ----------

function emptyAgingBuckets(): AgingBuckets {
  return {
    currentUsdCents: 0,
    days1to30UsdCents: 0,
    days31to60UsdCents: 0,
    days61to90UsdCents: 0,
    days90PlusUsdCents: 0,
    totalUsdCents: 0,
    totalZigCents: 0,
  };
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map((n) => Number.parseInt(n, 10) || 0);
  const [y2, m2, d2] = toIso.split('-').map((n) => Number.parseInt(n, 10) || 0);
  if (!y1 || !y2) return 0;
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.floor((utc2 - utc1) / 86_400_000);
}

function classifyBucket(daysPastDue: number): AgingItemDetail['bucket'] {
  if (daysPastDue <= 0) return 'current';
  if (daysPastDue <= 30) return '1_30';
  if (daysPastDue <= 60) return '31_60';
  if (daysPastDue <= 90) return '61_90';
  return '90_plus';
}

function addToBuckets(
  buckets: AgingBuckets,
  bucket: AgingItemDetail['bucket'],
  usd: number,
  zig: number
): void {
  if (bucket === 'current') buckets.currentUsdCents += usd;
  else if (bucket === '1_30') buckets.days1to30UsdCents += usd;
  else if (bucket === '31_60') buckets.days31to60UsdCents += usd;
  else if (bucket === '61_90') buckets.days61to90UsdCents += usd;
  else buckets.days90PlusUsdCents += usd;
  buckets.totalUsdCents += usd;
  buckets.totalZigCents += zig;
}

export function getCustomerStatement(
  db: Database,
  customerId: string,
  startDate: string,
  endDate: string
): CustomerStatement {
  const customer = getCustomers(db).find((c) => c.id === customerId);
  if (!customer) {
    throw new Error('Customer not found.');
  }

  const invRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT id, invoice_number, issue_date, due_date, status, fx_rate_micros,
            total_usd_cents, total_zig_cents
     FROM invoices
     WHERE customer_id = ? AND status NOT IN ('DRAFT', 'VOID')
     ORDER BY issue_date ASC, invoice_number ASC`,
    [customerId]
  );

  const rcptRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT r.id, r.invoice_id, r.receipt_number, r.payment_date, r.payment_method,
            r.settled_invoice_usd_cents, r.amount_paid_zig_cents,
            i.invoice_number
     FROM receipts r
     JOIN invoices i ON i.id = r.invoice_id
     WHERE r.customer_id = ?
     ORDER BY r.payment_date ASC, r.receipt_number ASC`,
    [customerId]
  );

  interface RawEvent {
    id: string;
    date: string;
    sortRank: number;
    type: StatementLine['type'];
    reference: string;
    description: string;
    debitUsdCents: number;
    creditUsdCents: number;
    debitZigCents: number;
    creditZigCents: number;
  }

  const events: RawEvent[] = [];

  for (const r of invRows) {
    events.push({
      id: `stmt_inv_${String(r.id)}`,
      date: String(r.issue_date),
      sortRank: 1,
      type: 'INVOICE',
      reference: `INV #${String(r.invoice_number)}`,
      description: `Invoice #${String(r.invoice_number)} (Due ${String(r.due_date)})`,
      debitUsdCents: Number(r.total_usd_cents),
      creditUsdCents: 0,
      debitZigCents: Number(r.total_zig_cents),
      creditZigCents: 0,
    });
  }

  const cnRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT cn.id, cn.invoice_id, cn.credit_note_number, cn.issue_date, cn.reason,
            cn.total_usd_cents, cn.total_zig_cents, i.invoice_number
     FROM credit_notes cn
     JOIN invoices i ON i.id = cn.invoice_id
     WHERE cn.customer_id = ?
     ORDER BY cn.issue_date ASC, cn.credit_note_number ASC`,
    [customerId]
  );

  // Aggregate receipts and credit notes per invoice up to statement endDate
  const paidByInv = new Map<string, { usd: number; zig: number }>();
  for (const r of rcptRows) {
    const pDate = String(r.payment_date);
    if (pDate > endDate) continue;
    const invId = String(r.invoice_id ?? '');
    if (!invId) continue;
    const prev = paidByInv.get(invId) ?? { usd: 0, zig: 0 };
    paidByInv.set(invId, {
      usd: prev.usd + Number(r.settled_invoice_usd_cents),
      zig: prev.zig + Number(r.amount_paid_zig_cents),
    });
  }
  const credByInv = new Map<string, { usd: number; zig: number }>();
  for (const cn of cnRows) {
    const cDate = String(cn.issue_date);
    if (cDate > endDate) continue;
    const invId = String(cn.invoice_id ?? '');
    if (!invId) continue;
    const prev = credByInv.get(invId) ?? { usd: 0, zig: 0 };
    credByInv.set(invId, {
      usd: prev.usd + Number(cn.total_usd_cents),
      zig: prev.zig + Number(cn.total_zig_cents),
    });
  }

  const unpaidInvoices: UnpaidInvoiceSummary[] = [];
  for (const r of invRows) {
    const issueDate = String(r.issue_date);
    if (issueDate > endDate) continue;
    const invId = String(r.id);
    const totalUsd = Number(r.total_usd_cents);
    const totalZig = Number(r.total_zig_cents);
    const paid = paidByInv.get(invId) ?? { usd: 0, zig: 0 };
    const cred = credByInv.get(invId) ?? { usd: 0, zig: 0 };
    const balUsd = totalUsd - paid.usd - cred.usd;
    if (balUsd <= 0) continue;

    const rawBalZig = totalZig - paid.zig - cred.zig;
    const balZig =
      rawBalZig > 0
        ? rawBalZig
        : usdCentsToZigCents(balUsd, Number(r.fx_rate_micros));
    const dueDate = String(r.due_date);
    const daysOverdue = Math.max(0, diffDaysIso(dueDate, endDate));
    const baseStatus = String(r.status) as InvoiceStatus;
    const effectiveStatus: InvoiceStatus =
      daysOverdue > 0 && baseStatus !== 'PAID' ? 'OVERDUE' : baseStatus;

    unpaidInvoices.push({
      invoiceId: invId,
      invoiceNumber: String(r.invoice_number),
      issueDate,
      dueDate,
      status: effectiveStatus,
      daysOverdue,
      totalUsdCents: totalUsd,
      totalZigCents: totalZig,
      paidUsdCents: paid.usd,
      creditedUsdCents: cred.usd,
      balanceDueUsdCents: balUsd,
      balanceDueZigCents: balZig,
    });
  }
  unpaidInvoices.sort(
    (a, b) => a.dueDate.localeCompare(b.dueDate) || a.invoiceNumber.localeCompare(b.invoiceNumber)
  );
  const totalUnpaidUsdCents = unpaidInvoices.reduce((s, i) => s + i.balanceDueUsdCents, 0);
  const totalUnpaidZigCents = unpaidInvoices.reduce((s, i) => s + i.balanceDueZigCents, 0);

  for (const r of rcptRows) {
    const methodLabel =
      String(r.payment_method) === 'USD_CASH' ? 'USD Cash' : 'TN Cybertech Bank (ZiG)';
    events.push({
      id: `stmt_rcpt_${String(r.id)}`,
      date: String(r.payment_date),
      sortRank: 2,
      type: 'RECEIPT',
      reference: `RCPT #${String(r.receipt_number)}`,
      description: `Payment (${methodLabel}) — Invoice #${String(r.invoice_number)}`,
      debitUsdCents: 0,
      creditUsdCents: Number(r.settled_invoice_usd_cents),
      debitZigCents: 0,
      creditZigCents: Number(r.amount_paid_zig_cents),
    });
  }

  for (const cn of cnRows) {
    const reasonText = String(cn.reason ?? '').trim();
    events.push({
      id: `stmt_cn_${String(cn.id)}`,
      date: String(cn.issue_date),
      sortRank: 3,
      type: 'CREDIT_NOTE',
      reference: String(cn.credit_note_number),
      description: `Credit Note for Invoice #${String(cn.invoice_number)}${reasonText ? ` (${reasonText})` : ''}`,
      debitUsdCents: 0,
      creditUsdCents: Number(cn.total_usd_cents),
      debitZigCents: 0,
      creditZigCents: Number(cn.total_zig_cents),
    });
  }

  events.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.sortRank !== b.sortRank) return a.sortRank - b.sortRank;
    return a.reference.localeCompare(b.reference);
  });

  let openingUsd = 0;
  let openingZig = 0;
  let totalInvoicedUsd = 0;
  let totalInvoicedZig = 0;
  let totalCreditedUsd = 0;
  let totalCreditedZig = 0;

  const inRange: RawEvent[] = [];
  for (const ev of events) {
    if (ev.date < startDate) {
      openingUsd += ev.debitUsdCents - ev.creditUsdCents;
      openingZig += ev.debitZigCents - ev.creditZigCents;
    } else if (ev.date <= endDate) {
      inRange.push(ev);
    }
  }

  let runningUsd = openingUsd;
  let runningZig = openingZig;
  const lines: StatementLine[] = inRange.map((ev) => {
    totalInvoicedUsd += ev.debitUsdCents;
    totalInvoicedZig += ev.debitZigCents;
    totalCreditedUsd += ev.creditUsdCents;
    totalCreditedZig += ev.creditZigCents;
    runningUsd += ev.debitUsdCents - ev.creditUsdCents;
    runningZig += ev.debitZigCents - ev.creditZigCents;
    return {
      id: ev.id,
      date: ev.date,
      type: ev.type,
      reference: ev.reference,
      description: ev.description,
      debitUsdCents: ev.debitUsdCents,
      creditUsdCents: ev.creditUsdCents,
      debitZigCents: ev.debitZigCents,
      creditZigCents: ev.creditZigCents,
      runningBalanceUsdCents: runningUsd,
      runningBalanceZigCents: runningZig,
    };
  });

  return {
    customer,
    startDate,
    endDate,
    openingBalanceUsdCents: openingUsd,
    openingBalanceZigCents: openingZig,
    totalInvoicedUsdCents: totalInvoicedUsd,
    totalInvoicedZigCents: totalInvoicedZig,
    totalCreditedUsdCents: totalCreditedUsd,
    totalCreditedZigCents: totalCreditedZig,
    closingBalanceUsdCents: runningUsd,
    closingBalanceZigCents: runningZig,
    unpaidInvoices,
    totalUnpaidUsdCents,
    totalUnpaidZigCents,
    lines,
  };
}

export function getAgingReport(db: Database, asOfDate: string): AgingReport {
  // Accounts Receivable Aging (Invoices posted on or before asOfDate with open balance as of asOfDate)
  const arQueryRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT i.id, i.invoice_number, i.customer_id, i.issue_date, i.due_date,
            i.fx_rate_micros, i.total_usd_cents, i.total_zig_cents,
            c.name AS customer_name, c.email AS customer_email,
            COALESCE(r.paid_usd, 0) AS paid_usd,
            COALESCE(r.paid_zig, 0) AS paid_zig,
            COALESCE(cn.cred_usd, 0) AS cred_usd,
            COALESCE(cn.cred_zig, 0) AS cred_zig
     FROM invoices i
     JOIN customers c ON c.id = i.customer_id
     LEFT JOIN (
       SELECT invoice_id,
              SUM(settled_invoice_usd_cents) AS paid_usd,
              SUM(amount_paid_zig_cents) AS paid_zig
       FROM receipts
       WHERE payment_date <= ?
       GROUP BY invoice_id
     ) r ON r.invoice_id = i.id
     LEFT JOIN (
       SELECT invoice_id,
              SUM(total_usd_cents) AS cred_usd,
              SUM(total_zig_cents) AS cred_zig
       FROM credit_notes
       WHERE issue_date <= ?
       GROUP BY invoice_id
     ) cn ON cn.invoice_id = i.id
     WHERE i.status NOT IN ('DRAFT', 'VOID')
       AND i.issue_date <= ?
     ORDER BY i.due_date ASC, i.invoice_number ASC`,
    [asOfDate, asOfDate, asOfDate]
  );

  const arMap = new Map<string, AgingPartyRow>();
  const arTotals = emptyAgingBuckets();

  for (const row of arQueryRows) {
    const balUsd = Number(row.total_usd_cents) - Number(row.paid_usd) - Number(row.cred_usd);
    if (balUsd <= 0) continue;

    const rawBalZig = Number(row.total_zig_cents) - Number(row.paid_zig) - Number(row.cred_zig);
    const balZig =
      rawBalZig > 0
        ? rawBalZig
        : usdCentsToZigCents(balUsd, Number(row.fx_rate_micros));

    const dueDate = String(row.due_date);
    const daysPastDue = Math.max(0, diffDaysIso(dueDate, asOfDate));
    const bucket = classifyBucket(daysPastDue);

    const custId = String(row.customer_id);
    let party = arMap.get(custId);
    if (!party) {
      party = {
        partyId: custId,
        partyName: String(row.customer_name),
        partyEmail: String(row.customer_email ?? ''),
        buckets: emptyAgingBuckets(),
        items: [],
      };
      arMap.set(custId, party);
    }

    const detail: AgingItemDetail = {
      id: String(row.id),
      reference: `#${String(row.invoice_number)}`,
      date: String(row.issue_date),
      dueDate,
      daysPastDue,
      bucket,
      balanceUsdCents: balUsd,
      balanceZigCents: balZig,
    };

    party.items.push(detail);
    addToBuckets(party.buckets, bucket, balUsd, balZig);
    addToBuckets(arTotals, bucket, balUsd, balZig);
  }

  const arRows = Array.from(arMap.values()).sort(
    (a, b) =>
      b.buckets.totalUsdCents - a.buckets.totalUsdCents ||
      a.partyName.localeCompare(b.partyName)
  );

  // Accounts Payable Aging (Unpaid vendor bills recorded on or before asOfDate)
  const apQueryRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT e.id, e.vendor_id, e.expense_date, e.reference, e.description,
            e.amount_usd_cents, e.amount_zig_cents,
            v.name AS vendor_name, v.email AS vendor_email
     FROM expenses e
     LEFT JOIN vendors v ON v.id = e.vendor_id
     WHERE e.status = 'UNPAID'
       AND e.expense_date <= ?
     ORDER BY e.expense_date ASC`,
    [asOfDate]
  );

  const apMap = new Map<string, AgingPartyRow>();
  const apTotals = emptyAgingBuckets();

  for (const row of apQueryRows) {
    const balUsd = Number(row.amount_usd_cents);
    const balZig = Number(row.amount_zig_cents);
    if (balUsd <= 0) continue;

    const expDate = String(row.expense_date);
    const daysPastDue = Math.max(0, diffDaysIso(expDate, asOfDate));
    const bucket = classifyBucket(daysPastDue);

    const partyId = row.vendor_id ? String(row.vendor_id) : 'direct_vendor';
    const partyName = row.vendor_name ? String(row.vendor_name) : 'Direct / Unassigned Vendor';
    let party = apMap.get(partyId);
    if (!party) {
      party = {
        partyId,
        partyName,
        partyEmail: String(row.vendor_email ?? ''),
        buckets: emptyAgingBuckets(),
        items: [],
      };
      apMap.set(partyId, party);
    }

    const refLabel = row.reference ? String(row.reference) : String(row.description).slice(0, 28);
    party.items.push({
      id: String(row.id),
      reference: refLabel,
      date: expDate,
      dueDate: expDate,
      daysPastDue,
      bucket,
      balanceUsdCents: balUsd,
      balanceZigCents: balZig,
    });

    addToBuckets(party.buckets, bucket, balUsd, balZig);
    addToBuckets(apTotals, bucket, balUsd, balZig);
  }

  const apRows = Array.from(apMap.values()).sort(
    (a, b) =>
      b.buckets.totalUsdCents - a.buckets.totalUsdCents ||
      a.partyName.localeCompare(b.partyName)
  );

  return {
    asOfDate,
    arRows,
    arTotals,
    apRows,
    apTotals,
  };
}

// ---------- Selective & Custom-Date Workspace Reset ----------

function buildDateClause(
  colExpr: string,
  mode: ResetOptions['mode'],
  startDate?: string,
  endDate?: string
): { sql: string; params: SqlValue[] } {
  if (mode !== 'CUSTOM_DATE') {
    return { sql: '1 = 1', params: [] };
  }
  const parts: string[] = [];
  const params: SqlValue[] = [];
  if (startDate && startDate.trim()) {
    parts.push(`${colExpr} >= ?`);
    params.push(startDate.trim());
  }
  if (endDate && endDate.trim()) {
    parts.push(`${colExpr} <= ?`);
    params.push(endDate.trim());
  }
  if (parts.length === 0) {
    return { sql: '1 = 1', params: [] };
  }
  return { sql: parts.join(' AND '), params };
}

function makeInPlaceholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

// ---------- Bank Statement Import & Reconciliation ----------

export function getBankTransactions(db: Database, accountId?: string): BankTransaction[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT bt.*, a.name AS account_name, je.entry_number AS matched_entry_number
     FROM bank_transactions bt
     JOIN accounts a ON a.id = bt.account_id
     LEFT JOIN journal_entries je ON je.id = bt.matched_journal_entry_id
     ${accountId ? 'WHERE bt.account_id = ?' : ''}
     ORDER BY bt.tx_date DESC, bt.imported_at DESC, bt.id DESC`,
    accountId ? [accountId] : []
  );

  return rows.map((r) => ({
    id: String(r.id),
    accountId: String(r.account_id),
    accountName: String(r.account_name),
    txDate: String(r.tx_date),
    description: String(r.description),
    reference: String(r.reference ?? ''),
    amountCents: Number(r.amount_cents),
    status: String(r.status) as BankTransactionStatus,
    matchedJournalEntryId: r.matched_journal_entry_id ? String(r.matched_journal_entry_id) : null,
    matchedEntryNumber: r.matched_entry_number ? String(r.matched_entry_number) : null,
    importedAt: String(r.imported_at),
  }));
}

export function importBankStatementRows(
  db: Database,
  input: {
    accountId: string;
    rows: Array<{ txDate: string; description: string; reference: string; amountCents: number }>;
  }
): { imported: number; skippedDuplicates: number } {
  const acc = queryOne<Record<string, unknown>>(db, 'SELECT id FROM accounts WHERE id = ?', [
    input.accountId,
  ]);
  if (!acc) throw new Error('Target bank/cash account not found.');

  let imported = 0;
  let skippedDuplicates = 0;
  const now = new Date().toISOString();

  db.run('BEGIN IMMEDIATE;');
  try {
    for (const row of input.rows) {
      if (!row.txDate || row.amountCents === 0) continue;
      const existing = queryOne<{ id: string }>(
        db,
        `SELECT id FROM bank_transactions
         WHERE account_id = ? AND tx_date = ? AND description = ? AND amount_cents = ?
         LIMIT 1`,
        [input.accountId, row.txDate, row.description.trim(), row.amountCents]
      );
      if (existing) {
        skippedDuplicates += 1;
        continue;
      }

      execRun(
        db,
        `INSERT INTO bank_transactions (
          id, account_id, tx_date, description, reference, amount_cents, status, matched_journal_entry_id, imported_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'UNMATCHED', NULL, ?)`,
        [
          newId('btx'),
          input.accountId,
          row.txDate,
          row.description.trim(),
          row.reference.trim(),
          row.amountCents,
          now,
        ]
      );
      imported += 1;
    }
    db.run('COMMIT;');
    return { imported, skippedDuplicates };
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function getBankMatchSuggestions(db: Database, bankTxId: string): BankMatchSuggestion[] {
  const tx = queryOne<Record<string, unknown>>(
    db,
    'SELECT * FROM bank_transactions WHERE id = ?',
    [bankTxId]
  );
  if (!tx) return [];

  const accountId = String(tx.account_id);
  const txDate = String(tx.tx_date);
  const txAmount = Number(tx.amount_cents);
  const absTxAmount = Math.abs(txAmount);
  const isZigAcc = accountId === 'acc_bank_zig';
  const suggestions: BankMatchSuggestion[] = [];

  const dayDiff = (d1: string, d2: string) => {
    const t1 = Date.parse(`${d1}T00:00:00Z`);
    const t2 = Date.parse(`${d2}T00:00:00Z`);
    if (Number.isNaN(t1) || Number.isNaN(t2)) return 999;
    return Math.abs(Math.round((t1 - t2) / 86_400_000));
  };

  // 1. Existing Journal Entries touching this cash/bank account that aren't already linked to a bank_transaction
  const jeRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT je.id, je.entry_number, je.entry_date, je.memo, je.reconciled,
            COALESCE(SUM(${isZigAcc ? 'jl.debit_zig_cents - jl.credit_zig_cents' : 'jl.debit_usd_cents - jl.credit_usd_cents'}), 0) AS net_cents
     FROM journal_entries je
     JOIN journal_lines jl ON jl.journal_entry_id = je.id
     WHERE jl.account_id = ?
       AND NOT EXISTS (
         SELECT 1 FROM bank_transactions bt
         WHERE bt.matched_journal_entry_id = je.id AND bt.status = 'MATCHED'
       )
     GROUP BY je.id
     HAVING net_cents != 0
     ORDER BY je.entry_date DESC`,
    [accountId]
  );

  for (const r of jeRows) {
    const netCents = Number(r.net_cents);
    // Must match direction (inflow vs outflow)
    if ((txAmount > 0 && netCents <= 0) || (txAmount < 0 && netCents >= 0)) continue;

    const absJe = Math.abs(netCents);
    const diffRatio = absTxAmount > 0 ? Math.abs(absJe - absTxAmount) / absTxAmount : 1;
    const days = dayDiff(txDate, String(r.entry_date));

    if (diffRatio <= 0.1 || days <= 14) {
      let score = 0;
      if (absJe === absTxAmount) score += 70;
      else if (diffRatio <= 0.03) score += 45;
      else if (diffRatio <= 0.1) score += 20;

      if (days === 0) score += 30;
      else if (days <= 3) score += 20;
      else if (days <= 14) score += 10;

      if (score >= 30) {
        suggestions.push({
          kind: 'JOURNAL',
          id: String(r.id),
          label: `${String(r.entry_number)} · ${String(r.memo)}`,
          date: String(r.entry_date),
          amountCents: netCents,
          score,
        });
      }
    }
  }

  // 2. If deposit, suggest open customer invoices
  if (txAmount > 0) {
    const settings = getOrganizationSettings(db);
    const openInvoices = getInvoices(db).filter(
      (inv) =>
        inv.status !== 'DRAFT' &&
        inv.status !== 'VOID' &&
        inv.status !== 'PAID' &&
        inv.totalUsdCents - inv.paidUsdCents - (inv.creditedUsdCents ?? 0) > 0
    );
    for (const inv of openInvoices) {
      const dueUsd = inv.totalUsdCents - inv.paidUsdCents - (inv.creditedUsdCents ?? 0);
      const dueCents = isZigAcc ? usdCentsToZigCents(dueUsd, settings.defaultFxRateMicros) : dueUsd;
      const diffRatio = absTxAmount > 0 ? Math.abs(dueCents - absTxAmount) / absTxAmount : 1;
      const descLower = String(tx.description).toLowerCase();
      const mentionsInv =
        descLower.includes(inv.invoiceNumber.toLowerCase()) ||
        (inv.customerName && descLower.includes(inv.customerName.toLowerCase().split(' ')[0]));
      let score = 0;
      if (diffRatio === 0) score += 65;
      else if (diffRatio <= 0.05) score += 45;
      else if (absTxAmount <= dueCents) score += 20;
      if (mentionsInv) score += 35;

      if (score >= 25) {
        suggestions.push({
          kind: 'INVOICE',
          id: inv.id,
          label: `Inv #${inv.invoiceNumber} · ${inv.customerName ?? 'Customer'}`,
          date: inv.issueDate,
          amountCents: dueCents,
          score,
        });
      }
    }
  } else {
    // 3. If withdrawal, suggest UNPAID vendor bills
    const settings = getOrganizationSettings(db);
    const unpaidBills = getExpenses(db).filter((e) => e.status === 'UNPAID');
    for (const bill of unpaidBills) {
      const billCents = isZigAcc
        ? bill.currencyCode === 'ZIG'
          ? bill.amountZigCents
          : usdCentsToZigCents(bill.amountUsdCents, settings.defaultFxRateMicros)
        : bill.amountUsdCents;
      const diffRatio = absTxAmount > 0 ? Math.abs(billCents - absTxAmount) / absTxAmount : 1;
      let score = 0;
      if (diffRatio === 0) score += 70;
      else if (diffRatio <= 0.05) score += 45;
      const descLower = String(tx.description).toLowerCase();
      if (bill.vendorName && descLower.includes(bill.vendorName.toLowerCase().split(' ')[0])) {
        score += 30;
      }
      if (score >= 30) {
        suggestions.push({
          kind: 'BILL',
          id: bill.id,
          label: `Bill · ${bill.vendorName ?? 'Vendor'} — ${bill.description}`,
          date: bill.expenseDate,
          amountCents: -billCents,
          score,
        });
      }
    }
  }

  return suggestions.sort((a, b) => b.score - a.score).slice(0, 8);
}

export function matchBankTransactionToJe(
  db: Database,
  bankTxId: string,
  journalEntryId: string
): void {
  const tx = queryOne<Record<string, unknown>>(
    db,
    'SELECT id FROM bank_transactions WHERE id = ?',
    [bankTxId]
  );
  if (!tx) throw new Error('Bank transaction not found.');
  const je = queryOne<Record<string, unknown>>(
    db,
    'SELECT id FROM journal_entries WHERE id = ?',
    [journalEntryId]
  );
  if (!je) throw new Error('Journal entry not found.');

  db.run('BEGIN IMMEDIATE;');
  try {
    execRun(
      db,
      `UPDATE bank_transactions
       SET status = 'MATCHED', matched_journal_entry_id = ?
       WHERE id = ?`,
      [journalEntryId, bankTxId]
    );
    execRun(db, 'UPDATE journal_entries SET reconciled = 1 WHERE id = ?', [journalEntryId]);
    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function unmatchBankTransaction(db: Database, bankTxId: string): void {
  execRun(
    db,
    `UPDATE bank_transactions
     SET status = 'UNMATCHED', matched_journal_entry_id = NULL
     WHERE id = ?`,
    [bankTxId]
  );
}

export function ignoreBankTransaction(db: Database, bankTxId: string): void {
  execRun(
    db,
    `UPDATE bank_transactions
     SET status = 'IGNORED', matched_journal_entry_id = NULL
     WHERE id = ?`,
    [bankTxId]
  );
}

export function deleteBankTransaction(db: Database, bankTxId: string): void {
  execRun(db, 'DELETE FROM bank_transactions WHERE id = ?', [bankTxId]);
}

export function reconcileBankTxAsInvoicePayment(
  db: Database,
  input: {
    bankTxId: string;
    invoiceId: string;
    fxRateMicros: number;
    settleFullRemaining?: boolean;
  }
): string {
  const tx = queryOne<Record<string, unknown>>(
    db,
    'SELECT * FROM bank_transactions WHERE id = ?',
    [input.bankTxId]
  );
  if (!tx) throw new Error('Bank transaction not found.');
  const amountCents = Number(tx.amount_cents);
  if (amountCents <= 0) {
    throw new Error('Only positive deposit transactions can settle a customer invoice.');
  }

  const paymentMethod: PaymentMethod =
    String(tx.account_id) === 'acc_cash_usd' ? 'USD_CASH' : 'ZIG_BANK';

  const receiptId = recordInvoicePayment(db, {
    invoiceId: input.invoiceId,
    paymentDate: String(tx.tx_date),
    paymentMethod,
    fxRateMicros: input.fxRateMicros,
    amountPaidCents: amountCents,
    settleFullRemaining: input.settleFullRemaining,
    notes: `Reconciled from bank feed: ${String(tx.description)}${tx.reference ? ` (${String(tx.reference)})` : ''}`,
  });

  const rcpt = queryOne<{ journal_entry_id: string | null }>(
    db,
    'SELECT journal_entry_id FROM receipts WHERE id = ?',
    [receiptId]
  );
  if (rcpt?.journal_entry_id) {
    matchBankTransactionToJe(db, input.bankTxId, String(rcpt.journal_entry_id));
  }
  return receiptId;
}

export function reconcileBankTxAsBillPayment(
  db: Database,
  bankTxId: string,
  expenseId: string
): void {
  const tx = queryOne<Record<string, unknown>>(
    db,
    'SELECT * FROM bank_transactions WHERE id = ?',
    [bankTxId]
  );
  if (!tx) throw new Error('Bank transaction not found.');
  if (Number(tx.amount_cents) >= 0) {
    throw new Error('Only withdrawal transactions can settle a vendor bill.');
  }

  markBillPaid(db, expenseId, String(tx.account_id), String(tx.tx_date));

  const billJe = queryOne<{ id: string }>(
    db,
    `SELECT id FROM journal_entries
     WHERE source_type = 'BILL_PAYMENT' AND source_id = ?
     ORDER BY created_at DESC LIMIT 1`,
    [expenseId]
  );
  if (billJe?.id) {
    matchBankTransactionToJe(db, bankTxId, String(billJe.id));
  }
}

export function reconcileBankTxAsExpense(
  db: Database,
  input: {
    bankTxId: string;
    categoryAccountId: string;
    vendorId: string | null;
    fxRateMicros: number;
    description?: string;
  }
): string {
  const tx = queryOne<Record<string, unknown>>(
    db,
    'SELECT * FROM bank_transactions WHERE id = ?',
    [input.bankTxId]
  );
  if (!tx) throw new Error('Bank transaction not found.');
  const amountCents = Number(tx.amount_cents);
  if (amountCents >= 0) {
    throw new Error('Expense categorization requires a withdrawal (negative) bank line.');
  }

  const accountId = String(tx.account_id);
  const currencyCode = accountId === 'acc_cash_usd' ? 'USD' : 'ZIG';

  const expId = recordExpense(db, {
    vendorId: input.vendorId,
    expenseDate: String(tx.tx_date),
    categoryAccountId: input.categoryAccountId,
    paymentAccountId: accountId,
    currencyCode,
    fxRateMicros: input.fxRateMicros,
    amountCents: Math.abs(amountCents),
    reference: String(tx.reference ?? ''),
    description: (input.description ?? String(tx.description)).trim(),
  });

  const exp = queryOne<{ journal_entry_id: string | null }>(
    db,
    'SELECT journal_entry_id FROM expenses WHERE id = ?',
    [expId]
  );
  if (exp?.journal_entry_id) {
    matchBankTransactionToJe(db, input.bankTxId, String(exp.journal_entry_id));
  }
  return expId;
}

export function reconcileBankTxAsManualJe(
  db: Database,
  input: {
    bankTxId: string;
    counterAccountId: string;
    fxRateMicros: number;
    memo?: string;
  }
): string {
  const tx = queryOne<Record<string, unknown>>(
    db,
    'SELECT * FROM bank_transactions WHERE id = ?',
    [input.bankTxId]
  );
  if (!tx) throw new Error('Bank transaction not found.');

  const accountId = String(tx.account_id);
  if (accountId === input.counterAccountId) {
    throw new Error('Counter account must differ from the bank/cash account.');
  }

  const rawCents = Number(tx.amount_cents);
  const absCents = Math.abs(rawCents);
  const isZig = accountId === 'acc_bank_zig';
  const usdCents = isZig ? zigCentsToUsdCents(absCents, input.fxRateMicros) : absCents;
  const zigCents = isZig ? absCents : usdCentsToZigCents(absCents, input.fxRateMicros);
  const isDeposit = rawCents > 0;
  const memo = (input.memo ?? String(tx.description)).trim() || 'Reconciled bank transaction';

  db.run('BEGIN IMMEDIATE;');
  try {
    const jeId = insertBalancedJournalEntry(db, {
      entryDate: String(tx.tx_date),
      sourceType: 'MANUAL',
      sourceId: input.bankTxId,
      memo,
      fxRateMicros: input.fxRateMicros,
      reconciled: true,
      lines: [
        {
          accountId,
          debitUsdCents: isDeposit ? usdCents : 0,
          creditUsdCents: isDeposit ? 0 : usdCents,
          debitZigCents: isDeposit ? zigCents : 0,
          creditZigCents: isDeposit ? 0 : zigCents,
          lineMemo: memo,
        },
        {
          accountId: input.counterAccountId,
          debitUsdCents: isDeposit ? 0 : usdCents,
          creditUsdCents: isDeposit ? usdCents : 0,
          debitZigCents: isDeposit ? 0 : zigCents,
          creditZigCents: isDeposit ? zigCents : 0,
          lineMemo: memo,
        },
      ],
    });

    execRun(
      db,
      `UPDATE bank_transactions
       SET status = 'MATCHED', matched_journal_entry_id = ?
       WHERE id = ?`,
      [jeId, input.bankTxId]
    );
    db.run('COMMIT;');
    return jeId;
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

// ---------- Recurring Invoices & Maintenance Contracts ----------

export function addDaysToIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function advanceRecurringDate(isoDate: string, frequency: RecurringFrequency): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (frequency === 'WEEKLY') {
    return addDaysToIso(isoDate, 7);
  }
  const monthsToAdd = frequency === 'MONTHLY' ? 1 : frequency === 'QUARTERLY' ? 3 : 12;
  const targetYear = y + Math.floor((m - 1 + monthsToAdd) / 12);
  const targetMonthZero = (m - 1 + monthsToAdd) % 12;
  const maxDayInMonth = new Date(Date.UTC(targetYear, targetMonthZero + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d || 1, maxDayInMonth);
  const dt = new Date(Date.UTC(targetYear, targetMonthZero, clampedDay));
  return dt.toISOString().slice(0, 10);
}

export function getRecurringInvoices(db: Database): RecurringInvoice[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT ri.*, c.name AS customer_name, c.email AS customer_email
     FROM recurring_invoices ri
     JOIN customers c ON c.id = ri.customer_id
     ORDER BY ri.active DESC, ri.next_run_date ASC, ri.title ASC`
  );
  const lineRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT * FROM recurring_invoice_lines ORDER BY sort_order ASC`
  );
  const linesMap = new Map<string, RecurringInvoiceLine[]>();
  for (const l of lineRows) {
    const rid = String(l.recurring_invoice_id);
    const arr = linesMap.get(rid) ?? [];
    arr.push({
      id: String(l.id),
      itemId: l.item_id ? String(l.item_id) : null,
      description: String(l.description),
      quantity: Number(l.quantity),
      unitPriceUsdCents: Number(l.unit_price_usd_cents),
      unitPriceZigCents: Number(l.unit_price_zig_cents),
      amountUsdCents: Number(l.amount_usd_cents),
      amountZigCents: Number(l.amount_zig_cents),
      sortOrder: Number(l.sort_order),
    });
    linesMap.set(rid, arr);
  }

  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    customerId: String(r.customer_id),
    customerName: String(r.customer_name),
    customerEmail: String(r.customer_email ?? ''),
    frequency: String(r.frequency) as RecurringFrequency,
    startDate: String(r.start_date),
    nextRunDate: String(r.next_run_date),
    paymentTermsDays: Number(r.payment_terms_days ?? 14),
    autoPost: Number(r.auto_post) === 1,
    active: Number(r.active) === 1,
    fxRateMicros: Number(r.fx_rate_micros),
    totalUsdCents: Number(r.total_usd_cents),
    totalZigCents: Number(r.total_zig_cents),
    notes: String(r.notes ?? ''),
    lastGeneratedAt: r.last_generated_at ? String(r.last_generated_at) : null,
    createdAt: String(r.created_at),
    lines: linesMap.get(String(r.id)) ?? [],
  }));
}

export function saveRecurringInvoice(
  db: Database,
  input: {
    id?: string;
    title: string;
    customerId: string;
    frequency: RecurringFrequency;
    startDate: string;
    nextRunDate: string;
    paymentTermsDays: number;
    autoPost: boolean;
    active?: boolean;
    fxRateMicros: number;
    notes: string;
    lines: Array<{
      itemId: string | null;
      description: string;
      quantity: number;
      unitPriceUsdCents: number;
    }>;
  }
): string {
  if (!input.title.trim()) throw new Error('Contract / schedule title is required.');
  if (input.lines.length === 0) throw new Error('Recurring invoice requires at least one line item.');

  const computedLines = input.lines.map((l, idx) => {
    const unitZig = usdCentsToZigCents(l.unitPriceUsdCents, input.fxRateMicros);
    const amtUsd = Math.round(l.quantity * l.unitPriceUsdCents);
    const amtZig = Math.round(l.quantity * unitZig);
    return {
      ...l,
      unitPriceZigCents: unitZig,
      amountUsdCents: amtUsd,
      amountZigCents: amtZig,
      sortOrder: idx,
    };
  });
  const totalUsd = computedLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const totalZig = computedLines.reduce((s, l) => s + l.amountZigCents, 0);

  db.run('BEGIN IMMEDIATE;');
  try {
    const recId = input.id ?? newId('rec');
    if (input.id) {
      execRun(
        db,
        `UPDATE recurring_invoices
         SET title = ?, customer_id = ?, frequency = ?, start_date = ?, next_run_date = ?,
             payment_terms_days = ?, auto_post = ?, active = COALESCE(?, active),
             fx_rate_micros = ?, total_usd_cents = ?, total_zig_cents = ?, notes = ?
         WHERE id = ?`,
        [
          input.title.trim(),
          input.customerId,
          input.frequency,
          input.startDate,
          input.nextRunDate,
          input.paymentTermsDays,
          input.autoPost ? 1 : 0,
          input.active !== undefined ? (input.active ? 1 : 0) : null,
          input.fxRateMicros,
          totalUsd,
          totalZig,
          input.notes.trim(),
          recId,
        ]
      );
      execRun(db, 'DELETE FROM recurring_invoice_lines WHERE recurring_invoice_id = ?', [recId]);
    } else {
      execRun(
        db,
        `INSERT INTO recurring_invoices (
          id, title, customer_id, frequency, start_date, next_run_date, payment_terms_days,
          auto_post, active, fx_rate_micros, total_usd_cents, total_zig_cents, notes,
          last_generated_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
        [
          recId,
          input.title.trim(),
          input.customerId,
          input.frequency,
          input.startDate,
          input.nextRunDate,
          input.paymentTermsDays,
          input.autoPost ? 1 : 0,
          input.active !== false ? 1 : 0,
          input.fxRateMicros,
          totalUsd,
          totalZig,
          input.notes.trim(),
          new Date().toISOString(),
        ]
      );
    }

    for (const l of computedLines) {
      execRun(
        db,
        `INSERT INTO recurring_invoice_lines (
          id, recurring_invoice_id, item_id, description, quantity,
          unit_price_usd_cents, unit_price_zig_cents, amount_usd_cents, amount_zig_cents, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId('recl'),
          recId,
          l.itemId,
          l.description.trim(),
          l.quantity,
          l.unitPriceUsdCents,
          l.unitPriceZigCents,
          l.amountUsdCents,
          l.amountZigCents,
          l.sortOrder,
        ]
      );
    }

    db.run('COMMIT;');
    return recId;
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function toggleRecurringInvoiceActive(db: Database, id: string): void {
  execRun(db, 'UPDATE recurring_invoices SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?', [id]);
}

export function deleteRecurringInvoice(db: Database, id: string): void {
  execRun(db, 'DELETE FROM recurring_invoices WHERE id = ?', [id]);
}

export function generateInvoiceFromRecurring(
  db: Database,
  recurringId: string,
  overrideIssueDate?: string
): { invoiceId: string; draftedDueToStock: boolean } {
  const rec = getRecurringInvoices(db).find((r) => r.id === recurringId);
  if (!rec) throw new Error('Recurring invoice schedule not found.');

  const settings = getOrganizationSettings(db);
  const issueDate = overrideIssueDate ?? rec.nextRunDate;
  const dueDate = addDaysToIso(issueDate, rec.paymentTermsDays);
  const fxRateMicros = settings.defaultFxRateMicros || rec.fxRateMicros;
  const lineInputs = rec.lines.map((l) => ({
    itemId: l.itemId,
    description: l.description,
    quantity: l.quantity,
    unitPriceUsdCents: l.unitPriceUsdCents,
  }));
  const noteText = rec.notes
    ? `${rec.notes}\nContract: ${rec.title} (${rec.frequency})`
    : `Recurring billing: ${rec.title} (${rec.frequency})`;

  let invoiceId = '';
  let draftedDueToStock = false;

  if (rec.autoPost) {
    try {
      invoiceId = saveInvoice(db, {
        customerId: rec.customerId,
        issueDate,
        dueDate,
        fxRateMicros,
        postImmediately: true,
        notes: noteText,
        lines: lineInputs,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('insufficient stock')) {
        draftedDueToStock = true;
        invoiceId = saveInvoice(db, {
          customerId: rec.customerId,
          issueDate,
          dueDate,
          fxRateMicros,
          postImmediately: false,
          notes: noteText,
          lines: lineInputs,
        });
      } else {
        throw err;
      }
    }
  } else {
    invoiceId = saveInvoice(db, {
      customerId: rec.customerId,
      issueDate,
      dueDate,
      fxRateMicros,
      postImmediately: false,
      notes: noteText,
      lines: lineInputs,
    });
  }

  const nextDate = advanceRecurringDate(rec.nextRunDate, rec.frequency);
  execRun(
    db,
    `UPDATE recurring_invoices SET next_run_date = ?, last_generated_at = ? WHERE id = ?`,
    [nextDate, new Date().toISOString(), rec.id]
  );

  return { invoiceId, draftedDueToStock };
}

export function runDueRecurringInvoices(
  db: Database,
  asOfDate: string = todayIso()
): { generatedIds: string[]; draftedDueToStock: number } {
  const due = getRecurringInvoices(db).filter(
    (r) => r.active && r.nextRunDate <= asOfDate
  );
  const generatedIds: string[] = [];
  let draftedDueToStock = 0;

  for (const r of due) {
    const res = generateInvoiceFromRecurring(db, r.id);
    generatedIds.push(res.invoiceId);
    if (res.draftedDueToStock) draftedDueToStock += 1;
  }

  return { generatedIds, draftedDueToStock };
}

// ---------- Purchase Orders & Stock Receiving ----------

export function getPurchaseOrders(db: Database): PurchaseOrder[] {
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT po.*, v.name AS vendor_name, v.email AS vendor_email
     FROM purchase_orders po
     JOIN vendors v ON v.id = po.vendor_id
     ORDER BY po.order_date DESC, po.po_number DESC`
  );
  const lineRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT * FROM purchase_order_lines ORDER BY sort_order ASC`
  );
  const linesMap = new Map<string, PurchaseOrderLine[]>();
  for (const l of lineRows) {
    const poid = String(l.purchase_order_id);
    const arr = linesMap.get(poid) ?? [];
    arr.push({
      id: String(l.id),
      itemId: l.item_id ? String(l.item_id) : null,
      description: String(l.description),
      quantity: Number(l.quantity),
      unitCostUsdCents: Number(l.unit_cost_usd_cents),
      unitCostZigCents: Number(l.unit_cost_zig_cents),
      amountUsdCents: Number(l.amount_usd_cents),
      amountZigCents: Number(l.amount_zig_cents),
      sortOrder: Number(l.sort_order),
    });
    linesMap.set(poid, arr);
  }

  return rows.map((r) => ({
    id: String(r.id),
    poNumber: String(r.po_number),
    vendorId: String(r.vendor_id),
    vendorName: String(r.vendor_name),
    vendorEmail: String(r.vendor_email ?? ''),
    orderDate: String(r.order_date),
    expectedDate: String(r.expected_date),
    status: String(r.status) as PurchaseOrderStatus,
    fxRateMicros: Number(r.fx_rate_micros),
    totalUsdCents: Number(r.total_usd_cents),
    totalZigCents: Number(r.total_zig_cents),
    notes: String(r.notes ?? ''),
    receivedDate: r.received_date ? String(r.received_date) : null,
    expenseId: r.expense_id ? String(r.expense_id) : null,
    journalEntryId: r.journal_entry_id ? String(r.journal_entry_id) : null,
    createdAt: String(r.created_at),
    lines: linesMap.get(String(r.id)) ?? [],
  }));
}

export function savePurchaseOrder(
  db: Database,
  input: {
    id?: string;
    vendorId: string;
    orderDate: string;
    expectedDate: string;
    status?: 'DRAFT' | 'SENT';
    fxRateMicros: number;
    notes: string;
    lines: Array<{
      itemId: string | null;
      description: string;
      quantity: number;
      unitCostUsdCents: number;
    }>;
  }
): string {
  if (!input.vendorId) throw new Error('Select a vendor for the purchase order.');
  if (input.lines.length === 0) {
    throw new Error('Purchase order must include at least one item.');
  }

  const computedLines = input.lines.map((l, idx) => {
    const unitZig = usdCentsToZigCents(l.unitCostUsdCents, input.fxRateMicros);
    const amtUsd = Math.round(l.quantity * l.unitCostUsdCents);
    const amtZig = Math.round(l.quantity * unitZig);
    return {
      ...l,
      unitCostZigCents: unitZig,
      amountUsdCents: amtUsd,
      amountZigCents: amtZig,
      sortOrder: idx,
    };
  });
  const totalUsd = computedLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const totalZig = computedLines.reduce((s, l) => s + l.amountZigCents, 0);
  const targetStatus = input.status ?? 'SENT';

  db.run('BEGIN IMMEDIATE;');
  try {
    let poId = input.id;
    if (poId) {
      const existing = queryOne<{ status: string }>(
        db,
        'SELECT status FROM purchase_orders WHERE id = ?',
        [poId]
      );
      if (!existing) throw new Error('Purchase order not found.');
      if (existing.status === 'RECEIVED' || existing.status === 'CANCELLED') {
        throw new Error('Cannot edit a received or cancelled purchase order.');
      }
      execRun(
        db,
        `UPDATE purchase_orders
         SET vendor_id = ?, order_date = ?, expected_date = ?, status = ?,
             fx_rate_micros = ?, total_usd_cents = ?, total_zig_cents = ?, notes = ?
         WHERE id = ?`,
        [
          input.vendorId,
          input.orderDate,
          input.expectedDate,
          targetStatus,
          input.fxRateMicros,
          totalUsd,
          totalZig,
          input.notes.trim(),
          poId,
        ]
      );
      execRun(db, 'DELETE FROM purchase_order_lines WHERE purchase_order_id = ?', [poId]);
    } else {
      const settingsRow = queryOne<Record<string, unknown>>(
        db,
        'SELECT COALESCE(next_po_num, 1) AS next_po FROM organization_settings WHERE id = 1'
      );
      const nextPoNum = Number(settingsRow?.next_po ?? 1);
      const poNumber = `PO-${padDocNumber(nextPoNum)}`;
      poId = newId('po');

      execRun(
        db,
        `INSERT INTO purchase_orders (
          id, po_number, vendor_id, order_date, expected_date, status,
          fx_rate_micros, total_usd_cents, total_zig_cents, notes,
          received_date, expense_id, journal_entry_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?)`,
        [
          poId,
          poNumber,
          input.vendorId,
          input.orderDate,
          input.expectedDate,
          targetStatus,
          input.fxRateMicros,
          totalUsd,
          totalZig,
          input.notes.trim(),
          new Date().toISOString(),
        ]
      );
      execRun(
        db,
        'UPDATE organization_settings SET next_po_num = COALESCE(next_po_num, 1) + 1 WHERE id = 1'
      );
    }

    for (const l of computedLines) {
      execRun(
        db,
        `INSERT INTO purchase_order_lines (
          id, purchase_order_id, item_id, description, quantity,
          unit_cost_usd_cents, unit_cost_zig_cents, amount_usd_cents, amount_zig_cents, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId('pol'),
          poId,
          l.itemId,
          l.description.trim(),
          l.quantity,
          l.unitCostUsdCents,
          l.unitCostZigCents,
          l.amountUsdCents,
          l.amountZigCents,
          l.sortOrder,
        ]
      );
    }

    db.run('COMMIT;');
    return poId;
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function updatePurchaseOrderStatus(
  db: Database,
  poId: string,
  status: 'SENT' | 'CANCELLED'
): void {
  const po = queryOne<{ status: string }>(
    db,
    'SELECT status FROM purchase_orders WHERE id = ?',
    [poId]
  );
  if (!po) throw new Error('Purchase order not found.');
  if (po.status === 'RECEIVED') {
    throw new Error('Received purchase orders cannot be modified.');
  }
  execRun(db, 'UPDATE purchase_orders SET status = ? WHERE id = ?', [status, poId]);
}

export function receivePurchaseOrder(
  db: Database,
  input: {
    poId: string;
    receiveDate: string;
    paymentAccountId: string; // acc_cash_usd, acc_bank_zig, or acc_ap
    fxRateMicros?: number;
  }
): { journalEntryId: string; expenseId: string | null } {
  const po = getPurchaseOrders(db).find((p) => p.id === input.poId);
  if (!po) throw new Error('Purchase order not found.');
  if (po.status === 'RECEIVED') {
    throw new Error('This purchase order has already been received.');
  }
  if (po.status === 'CANCELLED') {
    throw new Error('Cancelled purchase orders cannot be received.');
  }

  const fxRate = input.fxRateMicros ?? po.fxRateMicros;
  const totalUsd = po.lines.reduce((s, l) => s + l.amountUsdCents, 0);
  const totalZig = po.lines.reduce(
    (s, l) => s + usdCentsToZigCents(l.amountUsdCents, fxRate),
    0
  );
  if (totalUsd <= 0) {
    throw new Error('Purchase order total must be greater than zero to receive.');
  }

  db.run('BEGIN IMMEDIATE;');
  try {
    const debitByAccount = new Map<string, { usd: number; zig: number }>();
    const stockUpdates: Array<{
      itemId: string;
      sku: string;
      qty: number;
      unitCostUsd: number;
      newQty: number;
      nextWac: number;
    }> = [];

    for (const line of po.lines) {
      let debitAcc = 'acc_supplies';
      const lineZig = usdCentsToZigCents(line.amountUsdCents, fxRate);
      if (line.itemId) {
        const item = queryOne<Record<string, unknown>>(db, 'SELECT * FROM items WHERE id = ?', [
          line.itemId,
        ]);
        if (item && String(item.item_type) === 'PRODUCT') {
          debitAcc = String(item.asset_account_id);
          const oldQty = Number(item.stock_qty);
          const oldCost = Number(item.unit_cost_usd_cents);
          const newQty = oldQty + line.quantity;
          const nextWac =
            newQty > 0
              ? Math.round((oldQty * oldCost + line.quantity * line.unitCostUsdCents) / newQty)
              : line.unitCostUsdCents;
          stockUpdates.push({
            itemId: line.itemId,
            sku: String(item.sku),
            qty: line.quantity,
            unitCostUsd: line.unitCostUsdCents,
            newQty,
            nextWac,
          });
        }
      }
      const prev = debitByAccount.get(debitAcc) ?? { usd: 0, zig: 0 };
      debitByAccount.set(debitAcc, {
        usd: prev.usd + line.amountUsdCents,
        zig: prev.zig + lineZig,
      });
    }

    const jeLines: JournalLineInput[] = [];
    for (const [accId, amt] of debitByAccount.entries()) {
      jeLines.push({
        accountId: accId,
        debitUsdCents: amt.usd,
        creditUsdCents: 0,
        debitZigCents: amt.zig,
        creditZigCents: 0,
        lineMemo: `Stock/supplies received (${po.poNumber})`,
      });
    }
    const isAp = input.paymentAccountId === 'acc_ap';
    jeLines.push({
      accountId: input.paymentAccountId,
      debitUsdCents: 0,
      creditUsdCents: totalUsd,
      debitZigCents: 0,
      creditZigCents: totalZig,
      lineMemo: isAp ? `Accounts Payable (${po.poNumber})` : `PO payment (${po.poNumber})`,
    });

    const jeId = insertBalancedJournalEntry(db, {
      entryDate: input.receiveDate,
      sourceType: 'INVENTORY_RESTOCK',
      sourceId: po.id,
      memo: `PO ${po.poNumber} received from ${po.vendorName ?? 'Vendor'}`,
      fxRateMicros: fxRate,
      reconciled: !isAp,
      lines: jeLines,
    });

    for (const st of stockUpdates) {
      execRun(
        db,
        `UPDATE items SET stock_qty = ?, unit_cost_usd_cents = ? WHERE id = ?`,
        [st.newQty, st.nextWac, st.itemId]
      );
      execRun(
        db,
        `INSERT INTO inventory_movements (
          id, item_id, movement_date, movement_type, qty_delta, unit_cost_usd_cents,
          reference_type, reference_id, memo, journal_entry_id
        ) VALUES (?, ?, ?, 'PURCHASE', ?, ?, 'PURCHASE_ORDER', ?, ?, ?)`,
        [
          newId('mov'),
          st.itemId,
          input.receiveDate,
          st.qty,
          st.unitCostUsd,
          po.id,
          `Received ${po.poNumber} (${st.sku})`,
          jeId,
        ]
      );
    }

    // Create matching expense / unpaid AP bill record so it appears in Purchases & AP Aging
    const expId = newId('exp');
    const primaryDebitAcc = stockUpdates.length > 0 ? 'acc_inventory' : 'acc_supplies';
    const currencyCode = input.paymentAccountId === 'acc_bank_zig' ? 'ZIG' : 'USD';
    execRun(
      db,
      `INSERT INTO expenses (
        id, vendor_id, expense_date, category_account_id, payment_account_id,
        currency_code, fx_rate_micros, amount_usd_cents, amount_zig_cents,
        status, reference, description, journal_entry_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        expId,
        po.vendorId,
        input.receiveDate,
        primaryDebitAcc,
        input.paymentAccountId,
        currencyCode,
        fxRate,
        totalUsd,
        totalZig,
        isAp ? 'UNPAID' : 'PAID',
        po.poNumber,
        `Stock/Materials received via ${po.poNumber} (${po.lines.length} line${po.lines.length === 1 ? '' : 's'})`,
        jeId,
        new Date().toISOString(),
      ]
    );

    execRun(
      db,
      `UPDATE purchase_orders
       SET status = 'RECEIVED', received_date = ?, expense_id = ?, journal_entry_id = ?
       WHERE id = ?`,
      [input.receiveDate, expId, jeId, po.id]
    );

    db.run('COMMIT;');
    return { journalEntryId: jeId, expenseId: expId };
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function previewResetCounts(
  db: Database,
  mode: ResetOptions['mode'],
  startDate?: string,
  endDate?: string
): ResetCounts {
  if (mode === 'CUSTOM_DATE' && startDate && endDate && startDate > endDate) {
    return {
      invoices: 0,
      estimates: 0,
      receipts: 0,
      expenses: 0,
      inventory: 0,
      customers: 0,
      vendors: 0,
      journalEntries: 0,
    };
  }

  const invClause = buildDateClause('issue_date', mode, startDate, endDate);
  const estClause = buildDateClause('issue_date', mode, startDate, endDate);
  const rcptClause = buildDateClause('payment_date', mode, startDate, endDate);
  const expClause = buildDateClause('expense_date', mode, startDate, endDate);
  const movClause = buildDateClause('movement_date', mode, startDate, endDate);
  const custClause = buildDateClause('substr(created_at, 1, 10)', mode, startDate, endDate);
  const vendClause = buildDateClause('substr(created_at, 1, 10)', mode, startDate, endDate);
  const jeClause = buildDateClause('entry_date', mode, startDate, endDate);

  const count = (sql: string, params: SqlValue[]) =>
    Number(queryOne<{ cnt: number }>(db, sql, params)?.cnt ?? 0);

  return {
    invoices: count(`SELECT COUNT(*) AS cnt FROM invoices WHERE ${invClause.sql}`, invClause.params),
    estimates: count(`SELECT COUNT(*) AS cnt FROM estimates WHERE ${estClause.sql}`, estClause.params),
    receipts: count(`SELECT COUNT(*) AS cnt FROM receipts WHERE ${rcptClause.sql}`, rcptClause.params),
    expenses: count(`SELECT COUNT(*) AS cnt FROM expenses WHERE ${expClause.sql}`, expClause.params),
    inventory:
      mode === 'COMPLETE_BLANK'
        ? count('SELECT COUNT(*) AS cnt FROM items', [])
        : count(
            `SELECT COUNT(*) AS cnt FROM inventory_movements WHERE reference_type != 'INVOICE' AND ${movClause.sql}`,
            movClause.params
          ),
    customers: count(`SELECT COUNT(*) AS cnt FROM customers WHERE ${custClause.sql}`, custClause.params),
    vendors: count(`SELECT COUNT(*) AS cnt FROM vendors WHERE ${vendClause.sql}`, vendClause.params),
    journalEntries: count(
      `SELECT COUNT(*) AS cnt FROM journal_entries WHERE source_type IN ('OPENING','MANUAL','REVERSAL') AND ${jeClause.sql}`,
      jeClause.params
    ),
  };
}

export function resetWorkspaceData(db: Database, options: ResetOptions): ResetResult {
  const { mode, startDate, endDate, elements } = options;

  if (mode === 'CUSTOM_DATE') {
    if (!startDate && !endDate) {
      throw new Error('Specify a From Date and/or To Date for a custom date reset.');
    }
    if (startDate && endDate && startDate > endDate) {
      throw new Error('From Date cannot be later than To Date.');
    }
  }

  db.run('BEGIN IMMEDIATE;');
  try {
    const jeToDelete = new Set<string>();
    const touchedItemIds = new Set<string>();

    // 1. Target Customers (if resetting customers)
    const custClause = buildDateClause('substr(created_at, 1, 10)', mode, startDate, endDate);
    const targetCustomerIds = elements.customers
      ? queryAll<{ id: string }>(
          db,
          `SELECT id FROM customers WHERE ${custClause.sql}`,
          custClause.params
        ).map((r) => String(r.id))
      : [];

    // 2. Target Invoices (matching date/complete OR belonging to deleted customers)
    const invIdSet = new Set<string>();
    if (elements.invoices) {
      const invClause = buildDateClause('issue_date', mode, startDate, endDate);
      for (const r of queryAll<{ id: string }>(
        db,
        `SELECT id FROM invoices WHERE ${invClause.sql}`,
        invClause.params
      )) {
        invIdSet.add(String(r.id));
      }
    }
    if (targetCustomerIds.length > 0) {
      const ph = makeInPlaceholders(targetCustomerIds.length);
      for (const r of queryAll<{ id: string }>(
        db,
        `SELECT id FROM invoices WHERE customer_id IN (${ph})`,
        targetCustomerIds
      )) {
        invIdSet.add(String(r.id));
      }
    }
    const targetInvoiceIds = Array.from(invIdSet);

    // 3. Target Receipts (matching date/complete OR linked to deleted invoices OR deleted customers)
    const rcptIdSet = new Set<string>();
    if (elements.receipts) {
      const rcptClause = buildDateClause('payment_date', mode, startDate, endDate);
      for (const r of queryAll<{ id: string }>(
        db,
        `SELECT id FROM receipts WHERE ${rcptClause.sql}`,
        rcptClause.params
      )) {
        rcptIdSet.add(String(r.id));
      }
    }
    if (targetInvoiceIds.length > 0) {
      const ph = makeInPlaceholders(targetInvoiceIds.length);
      for (const r of queryAll<{ id: string }>(
        db,
        `SELECT id FROM receipts WHERE invoice_id IN (${ph})`,
        targetInvoiceIds
      )) {
        rcptIdSet.add(String(r.id));
      }
    }
    if (targetCustomerIds.length > 0) {
      const ph = makeInPlaceholders(targetCustomerIds.length);
      for (const r of queryAll<{ id: string }>(
        db,
        `SELECT id FROM receipts WHERE customer_id IN (${ph})`,
        targetCustomerIds
      )) {
        rcptIdSet.add(String(r.id));
      }
    }
    const targetReceiptIds = Array.from(rcptIdSet);

    // Delete Receipts and recalculate remaining invoice paid balances
    const affectedRemainingInvoiceIds = new Set<string>();
    if (targetReceiptIds.length > 0) {
      const ph = makeInPlaceholders(targetReceiptIds.length);
      const rcptRows = queryAll<{
        id: string;
        invoice_id: string;
        journal_entry_id: string | null;
      }>(
        db,
        `SELECT id, invoice_id, journal_entry_id FROM receipts WHERE id IN (${ph})`,
        targetReceiptIds
      );
      for (const r of rcptRows) {
        if (!invIdSet.has(String(r.invoice_id))) {
          affectedRemainingInvoiceIds.add(String(r.invoice_id));
        }
        if (r.journal_entry_id) jeToDelete.add(String(r.journal_entry_id));
      }
      execRun(db, `DELETE FROM receipts WHERE id IN (${ph})`, targetReceiptIds);
    }

    for (const remInvId of affectedRemainingInvoiceIds) {
      const inv = queryOne<{ total_usd_cents: number; status: string }>(
        db,
        'SELECT total_usd_cents, status FROM invoices WHERE id = ?',
        [remInvId]
      );
      if (!inv || inv.status === 'VOID') continue;
      const sums = queryOne<{ paid_usd: number; paid_zig: number }>(
        db,
        `SELECT COALESCE(SUM(settled_invoice_usd_cents), 0) AS paid_usd,
                COALESCE(SUM(amount_paid_zig_cents), 0) AS paid_zig
         FROM receipts WHERE invoice_id = ?`,
        [remInvId]
      );
      const paidUsd = Number(sums?.paid_usd ?? 0);
      const paidZig = Number(sums?.paid_zig ?? 0);
      const totalUsd = Number(inv.total_usd_cents);
      const nextStatus: InvoiceStatus =
        paidUsd >= totalUsd && totalUsd > 0 ? 'PAID' : paidUsd > 0 ? 'PARTIAL' : 'SENT';
      execRun(
        db,
        'UPDATE invoices SET paid_usd_cents = ?, paid_zig_cents = ?, status = ? WHERE id = ?',
        [paidUsd, paidZig, nextStatus, remInvId]
      );
    }

    // 4. Delete Credit Notes linked to deleted invoices/customers, then Invoices
    if (targetInvoiceIds.length > 0 || targetCustomerIds.length > 0) {
      const cnIdSet = new Set<string>();
      if (targetInvoiceIds.length > 0) {
        const ph = makeInPlaceholders(targetInvoiceIds.length);
        for (const cn of queryAll<{ id: string }>(
          db,
          `SELECT id FROM credit_notes WHERE invoice_id IN (${ph})`,
          targetInvoiceIds
        )) {
          cnIdSet.add(String(cn.id));
        }
      }
      if (targetCustomerIds.length > 0) {
        const ph = makeInPlaceholders(targetCustomerIds.length);
        for (const cn of queryAll<{ id: string }>(
          db,
          `SELECT id FROM credit_notes WHERE customer_id IN (${ph})`,
          targetCustomerIds
        )) {
          cnIdSet.add(String(cn.id));
        }
      }
      const targetCnIds = Array.from(cnIdSet);
      if (targetCnIds.length > 0) {
        const phCn = makeInPlaceholders(targetCnIds.length);
        for (const cn of queryAll<{ id: string; journal_entry_id: string | null }>(
          db,
          `SELECT id, journal_entry_id FROM credit_notes WHERE id IN (${phCn})`,
          targetCnIds
        )) {
          if (cn.journal_entry_id) jeToDelete.add(String(cn.journal_entry_id));
        }
        for (const mv of queryAll<{ item_id: string }>(
          db,
          `SELECT item_id FROM inventory_movements WHERE reference_type = 'CREDIT_NOTE' AND reference_id IN (${phCn})`,
          targetCnIds
        )) {
          touchedItemIds.add(String(mv.item_id));
        }
        execRun(
          db,
          `DELETE FROM inventory_movements WHERE reference_type = 'CREDIT_NOTE' AND reference_id IN (${phCn})`,
          targetCnIds
        );
        execRun(db, `DELETE FROM credit_notes WHERE id IN (${phCn})`, targetCnIds);
      }
    }

    if (targetInvoiceIds.length > 0) {
      const ph = makeInPlaceholders(targetInvoiceIds.length);
      const invRows = queryAll<{ id: string; journal_entry_id: string | null }>(
        db,
        `SELECT id, journal_entry_id FROM invoices WHERE id IN (${ph})`,
        targetInvoiceIds
      );
      for (const r of invRows) {
        if (r.journal_entry_id) jeToDelete.add(String(r.journal_entry_id));
      }
      for (const je of queryAll<{ id: string }>(
        db,
        `SELECT id FROM journal_entries WHERE source_type IN ('INVOICE', 'REVERSAL') AND source_id IN (${ph})`,
        targetInvoiceIds
      )) {
        jeToDelete.add(String(je.id));
      }
      for (const mv of queryAll<{ item_id: string }>(
        db,
        `SELECT item_id FROM inventory_movements WHERE reference_type = 'INVOICE' AND reference_id IN (${ph})`,
        targetInvoiceIds
      )) {
        touchedItemIds.add(String(mv.item_id));
      }
      execRun(
        db,
        `DELETE FROM inventory_movements WHERE reference_type = 'INVOICE' AND reference_id IN (${ph})`,
        targetInvoiceIds
      );
      execRun(db, `DELETE FROM invoices WHERE id IN (${ph})`, targetInvoiceIds);
    }

    // 5. Target Estimates (matching date/complete OR belonging to deleted customers)
    const estIdSet = new Set<string>();
    if (elements.estimates) {
      const estClause = buildDateClause('issue_date', mode, startDate, endDate);
      for (const r of queryAll<{ id: string }>(
        db,
        `SELECT id FROM estimates WHERE ${estClause.sql}`,
        estClause.params
      )) {
        estIdSet.add(String(r.id));
      }
    }
    if (targetCustomerIds.length > 0) {
      const ph = makeInPlaceholders(targetCustomerIds.length);
      for (const r of queryAll<{ id: string }>(
        db,
        `SELECT id FROM estimates WHERE customer_id IN (${ph})`,
        targetCustomerIds
      )) {
        estIdSet.add(String(r.id));
      }
    }
    const targetEstimateIds = Array.from(estIdSet);
    if (targetEstimateIds.length > 0) {
      const ph = makeInPlaceholders(targetEstimateIds.length);
      execRun(
        db,
        `UPDATE invoices SET estimate_id = NULL WHERE estimate_id IN (${ph})`,
        targetEstimateIds
      );
      execRun(db, `DELETE FROM estimates WHERE id IN (${ph})`, targetEstimateIds);
    }

    // 6. Target Purchase Orders (when expenses or vendors are reset) & Expenses/Bills
    const targetVendorIdsForReset = elements.vendors
      ? queryAll<{ id: string }>(
          db,
          `SELECT id FROM vendors WHERE ${buildDateClause('substr(created_at, 1, 10)', mode, startDate, endDate).sql}`,
          buildDateClause('substr(created_at, 1, 10)', mode, startDate, endDate).params
        ).map((r) => String(r.id))
      : [];

    const poIdSet = new Set<string>();
    if (elements.expenses) {
      if (mode === 'COMPLETE_BLANK') {
        for (const r of queryAll<{ id: string }>(db, 'SELECT id FROM purchase_orders')) {
          poIdSet.add(String(r.id));
        }
      } else {
        const poClause = buildDateClause('order_date', mode, startDate, endDate);
        for (const r of queryAll<{ id: string }>(
          db,
          `SELECT id FROM purchase_orders WHERE ${poClause.sql}`,
          poClause.params
        )) {
          poIdSet.add(String(r.id));
        }
      }
    }
    if (targetVendorIdsForReset.length > 0) {
      const ph = makeInPlaceholders(targetVendorIdsForReset.length);
      for (const r of queryAll<{ id: string }>(
        db,
        `SELECT id FROM purchase_orders WHERE vendor_id IN (${ph})`,
        targetVendorIdsForReset
      )) {
        poIdSet.add(String(r.id));
      }
    }
    const targetPoIds = Array.from(poIdSet);
    if (targetPoIds.length > 0) {
      const phPo = makeInPlaceholders(targetPoIds.length);
      for (const r of queryAll<{ journal_entry_id: string | null }>(
        db,
        `SELECT journal_entry_id FROM purchase_orders WHERE id IN (${phPo})`,
        targetPoIds
      )) {
        if (r.journal_entry_id) jeToDelete.add(String(r.journal_entry_id));
      }
      for (const mv of queryAll<{ item_id: string }>(
        db,
        `SELECT item_id FROM inventory_movements WHERE reference_type = 'PURCHASE_ORDER' AND reference_id IN (${phPo})`,
        targetPoIds
      )) {
        touchedItemIds.add(String(mv.item_id));
      }
      execRun(
        db,
        `DELETE FROM inventory_movements WHERE reference_type = 'PURCHASE_ORDER' AND reference_id IN (${phPo})`,
        targetPoIds
      );
      execRun(db, `DELETE FROM purchase_orders WHERE id IN (${phPo})`, targetPoIds);
    }

    let deletedExpenseCount = 0;
    if (elements.expenses) {
      const expClause = buildDateClause('expense_date', mode, startDate, endDate);
      const expRows = queryAll<{ id: string; journal_entry_id: string | null }>(
        db,
        `SELECT id, journal_entry_id FROM expenses WHERE ${expClause.sql}`,
        expClause.params
      );
      const targetExpenseIds = expRows.map((r) => String(r.id));
      deletedExpenseCount = targetExpenseIds.length;
      if (targetExpenseIds.length > 0) {
        const ph = makeInPlaceholders(targetExpenseIds.length);
        for (const r of expRows) {
          if (r.journal_entry_id) jeToDelete.add(String(r.journal_entry_id));
        }
        for (const je of queryAll<{ id: string }>(
          db,
          `SELECT id FROM journal_entries WHERE source_type IN ('EXPENSE', 'BILL_PAYMENT') AND source_id IN (${ph})`,
          targetExpenseIds
        )) {
          jeToDelete.add(String(je.id));
        }
        execRun(db, `UPDATE purchase_orders SET expense_id = NULL WHERE expense_id IN (${ph})`, targetExpenseIds);
        execRun(db, `DELETE FROM expenses WHERE id IN (${ph})`, targetExpenseIds);
      }
    }

    // 7. Inventory & Stock Movements
    let deletedInventoryCount = 0;
    if (elements.inventory) {
      if (mode === 'COMPLETE_BLANK') {
        deletedInventoryCount = Number(
          queryOne<{ cnt: number }>(db, 'SELECT COUNT(*) AS cnt FROM items')?.cnt ?? 0
        );
        for (const mv of queryAll<{ journal_entry_id: string | null }>(
          db,
          `SELECT journal_entry_id FROM inventory_movements WHERE journal_entry_id IS NOT NULL AND reference_type != 'OPENING'`
        )) {
          if (mv.journal_entry_id) jeToDelete.add(String(mv.journal_entry_id));
        }
        for (const je of queryAll<{ id: string }>(
          db,
          `SELECT id FROM journal_entries WHERE source_type IN ('INVENTORY_RESTOCK', 'INVENTORY_ADJ')`
        )) {
          jeToDelete.add(String(je.id));
        }
        execRun(db, 'UPDATE invoice_lines SET item_id = NULL');
        execRun(db, 'UPDATE estimate_lines SET item_id = NULL');
        execRun(db, 'UPDATE credit_note_lines SET item_id = NULL');
        execRun(db, 'UPDATE recurring_invoice_lines SET item_id = NULL');
        execRun(db, 'UPDATE purchase_order_lines SET item_id = NULL');
        execRun(db, 'DELETE FROM inventory_movements');
        execRun(db, 'DELETE FROM items');
      } else {
        const movClause = buildDateClause('movement_date', mode, startDate, endDate);
        const movRows = queryAll<{
          id: string;
          item_id: string;
          reference_type: string;
          journal_entry_id: string | null;
        }>(
          db,
          `SELECT id, item_id, reference_type, journal_entry_id
           FROM inventory_movements
           WHERE reference_type != 'INVOICE' AND ${movClause.sql}`,
          movClause.params
        );
        deletedInventoryCount = movRows.length;
        if (movRows.length > 0) {
          const movIds = movRows.map((m) => String(m.id));
          const ph = makeInPlaceholders(movIds.length);
          for (const m of movRows) {
            touchedItemIds.add(String(m.item_id));
            if (m.journal_entry_id && m.reference_type !== 'OPENING') {
              jeToDelete.add(String(m.journal_entry_id));
            }
          }
          execRun(db, `DELETE FROM inventory_movements WHERE id IN (${ph})`, movIds);
        }
      }
    }

    // Recalculate stock_qty on any items whose movements were altered
    if (!(mode === 'COMPLETE_BLANK' && elements.inventory)) {
      for (const itemId of touchedItemIds) {
        const sumRow = queryOne<{ qty: number }>(
          db,
          'SELECT COALESCE(SUM(qty_delta), 0) AS qty FROM inventory_movements WHERE item_id = ?',
          [itemId]
        );
        execRun(db, 'UPDATE items SET stock_qty = ? WHERE id = ?', [
          Number(sumRow?.qty ?? 0),
          itemId,
        ]);
      }
    }

    // 8. Opening & Manual Journal Entries
    let deletedManualJeCount = 0;
    if (elements.journalEntries) {
      const jeClause = buildDateClause('entry_date', mode, startDate, endDate);
      const manualJes = queryAll<{ id: string }>(
        db,
        `SELECT id FROM journal_entries
         WHERE source_type IN ('OPENING', 'MANUAL', 'REVERSAL') AND ${jeClause.sql}`,
        jeClause.params
      );
      deletedManualJeCount = manualJes.length;
      for (const je of manualJes) {
        jeToDelete.add(String(je.id));
      }
    }

    // Expand jeToDelete to include any reversal JEs pointing to entries we're deleting
    if (jeToDelete.size > 0) {
      const baseIds = Array.from(jeToDelete);
      const ph = makeInPlaceholders(baseIds.length);
      for (const rev of queryAll<{ id: string }>(
        db,
        `SELECT id FROM journal_entries WHERE reversed_entry_id IN (${ph})`,
        baseIds
      )) {
        jeToDelete.add(String(rev.id));
      }
    }

    // 8b. Clear imported bank feed rows when doing a complete ledger/blank reset
    if (mode === 'COMPLETE_BLANK' && elements.journalEntries) {
      execRun(db, 'DELETE FROM bank_transactions');
    } else if (mode === 'CUSTOM_DATE' && elements.journalEntries) {
      const btClause = buildDateClause('tx_date', mode, startDate, endDate);
      execRun(db, `DELETE FROM bank_transactions WHERE ${btClause.sql}`, btClause.params);
    }

    // Safely unlink or skip any JEs still referenced by kept records, then delete
    if (jeToDelete.size > 0) {
      const candidateIds = Array.from(jeToDelete);
      for (const jeId of candidateIds) {
        execRun(
          db,
          `UPDATE bank_transactions
           SET matched_journal_entry_id = NULL, status = 'UNMATCHED'
           WHERE matched_journal_entry_id = ?`,
          [jeId]
        );
        // If an OPENING JE is being removed while kept inventory movements reference it, unlink movement JE ref
        if (elements.journalEntries) {
          execRun(
            db,
            'UPDATE inventory_movements SET journal_entry_id = NULL WHERE journal_entry_id = ?',
            [jeId]
          );
        }
        const refCount = Number(
          queryOne<{ cnt: number }>(
            db,
            `SELECT (
              (SELECT COUNT(*) FROM invoices WHERE journal_entry_id = ?) +
              (SELECT COUNT(*) FROM receipts WHERE journal_entry_id = ?) +
              (SELECT COUNT(*) FROM credit_notes WHERE journal_entry_id = ?) +
              (SELECT COUNT(*) FROM expenses WHERE journal_entry_id = ?) +
              (SELECT COUNT(*) FROM purchase_orders WHERE journal_entry_id = ?) +
              (SELECT COUNT(*) FROM inventory_movements WHERE journal_entry_id = ?)
            ) AS cnt`,
            [jeId, jeId, jeId, jeId, jeId, jeId]
          )?.cnt ?? 0
        );
        if (refCount === 0) {
          execRun(db, 'UPDATE journal_entries SET reversed_entry_id = NULL WHERE reversed_entry_id = ?', [jeId]);
          execRun(db, 'DELETE FROM journal_entries WHERE id = ?', [jeId]);
        }
      }
    }

    // 9. Vendors & Customers
    let deletedVendorCount = 0;
    if (elements.vendors) {
      deletedVendorCount = targetVendorIdsForReset.length;
      if (targetVendorIdsForReset.length > 0) {
        const ph = makeInPlaceholders(targetVendorIdsForReset.length);
        execRun(db, `UPDATE expenses SET vendor_id = NULL WHERE vendor_id IN (${ph})`, targetVendorIdsForReset);
        execRun(db, `DELETE FROM vendors WHERE id IN (${ph})`, targetVendorIdsForReset);
      }
    }

    if (elements.invoices) {
      if (mode === 'COMPLETE_BLANK') {
        execRun(db, 'DELETE FROM recurring_invoices');
      } else {
        const recClause = buildDateClause('start_date', mode, startDate, endDate);
        execRun(db, `DELETE FROM recurring_invoices WHERE ${recClause.sql}`, recClause.params);
      }
    }

    if (targetCustomerIds.length > 0) {
      const ph = makeInPlaceholders(targetCustomerIds.length);
      execRun(db, `DELETE FROM recurring_invoices WHERE customer_id IN (${ph})`, targetCustomerIds);
      execRun(db, `DELETE FROM customers WHERE id IN (${ph})`, targetCustomerIds);
    }

    // 10. Reset Document Numbering (safely above any remaining documents so UNIQUE never collides)
    if (elements.documentNumbers) {
      const maxInv = Number(
        queryOne<{ m: number }>(
          db,
          'SELECT COALESCE(MAX(CAST(invoice_number AS INTEGER)), 0) AS m FROM invoices'
        )?.m ?? 0
      );
      const maxEst = Number(
        queryOne<{ m: number }>(
          db,
          'SELECT COALESCE(MAX(CAST(estimate_number AS INTEGER)), 0) AS m FROM estimates'
        )?.m ?? 0
      );
      const maxRcpt = Number(
        queryOne<{ m: number }>(
          db,
          'SELECT COALESCE(MAX(CAST(receipt_number AS INTEGER)), 0) AS m FROM receipts'
        )?.m ?? 0
      );
      const maxCn = Number(
        queryOne<{ m: number }>(
          db,
          "SELECT COALESCE(MAX(CAST(REPLACE(credit_note_number, 'CN-', '') AS INTEGER)), 0) AS m FROM credit_notes"
        )?.m ?? 0
      );
      const maxPo = Number(
        queryOne<{ m: number }>(
          db,
          "SELECT COALESCE(MAX(CAST(REPLACE(po_number, 'PO-', '') AS INTEGER)), 0) AS m FROM purchase_orders"
        )?.m ?? 0
      );
      execRun(
        db,
        `UPDATE organization_settings
         SET next_invoice_num = ?, next_estimate_num = ?, next_receipt_num = ?, next_credit_note_num = ?, next_po_num = ?
         WHERE id = 1`,
        [maxInv + 1, maxEst + 1, maxRcpt + 1, maxCn + 1, maxPo + 1]
      );
    }

    // 11. Reset Organization Settings (only in Complete Blank mode if selected)
    if (mode === 'COMPLETE_BLANK' && elements.settings) {
      execRun(
        db,
        `UPDATE organization_settings SET
          company_name = 'OLCOMMZ INTERNATIONAL',
          bpn_number = 'BPN# 0200243362',
          address_line_1 = '8 Albany Rd, Tegela',
          address_line_2 = 'Bulawayo, Bulawayo 00263',
          country = 'Zimbabwe',
          phone = '+263292202031',
          mobile = '0777765520',
          website = 'olcommz-international.bitrix24.site',
          bank_title = 'Banking Details ZIG ACCOUNT',
          bank_name = 'BANK: TN CYBERTECH BANK',
          bank_branch = 'BAMBANANI CENTRE',
          bank_city = 'BULAWAYO',
          bank_account_name = 'ACC NAME: OLCOMMZ INTERNATIONAL',
          bank_account_number = 'ACC # 1036889687',
          cash_payment_note = 'USD PAYMENT IS IN CASH',
          tagline = 'Your One Stop all Communications Shop. IP-TECH REDEFINED',
          default_fx_rate_micros = 33000000
         WHERE id = 1`
      );
    }

    db.run('COMMIT;');

    return {
      mode,
      deleted: {
        invoices: targetInvoiceIds.length,
        estimates: targetEstimateIds.length,
        receipts: targetReceiptIds.length,
        expenses: deletedExpenseCount,
        inventory: deletedInventoryCount,
        customers: targetCustomerIds.length,
        vendors: deletedVendorCount,
        journalEntries: deletedManualJeCount,
      },
    };
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

// ---------- Bulk CSV Import (Customers & Catalog) ----------

export function bulkImportCustomers(
  db: Database,
  rows: ParsedCustomerCsvRow[],
  duplicatePolicy: 'SKIP' | 'UPDATE' = 'SKIP'
): { inserted: number; updated: number; skipped: number } {
  const existingRows = queryAll<Record<string, unknown>>(
    db,
    'SELECT id, name, email, phone, address, notes FROM customers'
  );
  const byName = new Map<
    string,
    { id: string; email: string; phone: string; address: string; notes: string }
  >();
  for (const r of existingRows) {
    byName.set(String(r.name).trim().toLowerCase(), {
      id: String(r.id),
      email: String(r.email ?? ''),
      phone: String(r.phone ?? ''),
      address: String(r.address ?? ''),
      notes: String(r.notes ?? ''),
    });
  }

  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  db.run('BEGIN IMMEDIATE;');
  try {
    for (const row of rows) {
      const name = row.name.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const existing = byName.get(key);
      if (existing) {
        if (duplicatePolicy === 'UPDATE') {
          const email = row.email.trim() || existing.email;
          const phone = row.phone.trim() || existing.phone;
          const address = row.address.trim() || existing.address;
          const notes = row.notes.trim() || existing.notes;
          execRun(
            db,
            'UPDATE customers SET email = ?, phone = ?, address = ?, notes = ? WHERE id = ?',
            [email, phone, address, notes, existing.id]
          );
          byName.set(key, { id: existing.id, email, phone, address, notes });
          updated += 1;
        } else {
          skipped += 1;
        }
        continue;
      }

      const id = newId('cust');
      execRun(
        db,
        `INSERT INTO customers (id, name, email, phone, address, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          name,
          row.email.trim(),
          row.phone.trim(),
          row.address.trim(),
          row.notes.trim(),
          new Date().toISOString(),
        ]
      );
      byName.set(key, {
        id,
        email: row.email.trim(),
        phone: row.phone.trim(),
        address: row.address.trim(),
        notes: row.notes.trim(),
      });
      inserted += 1;
    }

    db.run('COMMIT;');
    return { inserted, updated, skipped };
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export function bulkImportItems(
  db: Database,
  rows: ParsedItemCsvRow[],
  duplicatePolicy: 'SKIP' | 'UPDATE' = 'SKIP'
): { inserted: number; updated: number; skipped: number } {
  const settings = getOrganizationSettings(db);
  const existingRows = queryAll<Record<string, unknown>>(db, 'SELECT id, sku FROM items');
  const bySku = new Map<string, string>();
  for (const r of existingRows) {
    bySku.set(String(r.sku).trim().toUpperCase(), String(r.id));
  }

  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  db.run('BEGIN IMMEDIATE;');
  try {
    for (const row of rows) {
      const sku = row.sku.trim().toUpperCase();
      const name = row.name.trim();
      if (!sku || !name) continue;
      const incomeAcc = row.itemType === 'PRODUCT' ? 'acc_hw_sales' : 'acc_sales';
      const existingId = bySku.get(sku);

      if (existingId) {
        if (duplicatePolicy === 'UPDATE') {
          execRun(
            db,
            `UPDATE items SET
              name = ?, description = ?, item_type = ?,
              unit_cost_usd_cents = ?, unit_price_usd_cents = ?, reorder_level = ?,
              income_account_id = ?, active = 1
             WHERE id = ?`,
            [
              name,
              row.description.trim(),
              row.itemType,
              row.itemType === 'PRODUCT' ? row.unitCostUsdCents : 0,
              row.unitPriceUsdCents,
              row.reorderLevel,
              incomeAcc,
              existingId,
            ]
          );
          updated += 1;
        } else {
          skipped += 1;
        }
        continue;
      }

      const id = newId('item');
      const initQty = row.itemType === 'PRODUCT' ? Math.max(0, row.stockQty) : 0;
      const unitCost = row.itemType === 'PRODUCT' ? Math.max(0, row.unitCostUsdCents) : 0;

      execRun(
        db,
        `INSERT INTO items (
          id, sku, name, description, item_type,
          unit_cost_usd_cents, unit_price_usd_cents, stock_qty, reorder_level,
          income_account_id, cogs_account_id, asset_account_id, active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'acc_cogs', 'acc_inventory', 1)`,
        [
          id,
          sku,
          name,
          row.description.trim(),
          row.itemType,
          unitCost,
          row.unitPriceUsdCents,
          initQty,
          row.reorderLevel,
          incomeAcc,
        ]
      );

      if (row.itemType === 'PRODUCT' && initQty > 0 && unitCost > 0) {
        const valUsd = Math.round(initQty * unitCost);
        const valZig = usdCentsToZigCents(valUsd, settings.defaultFxRateMicros);
        const jeId = insertBalancedJournalEntry(db, {
          entryDate: todayIso(),
          sourceType: 'INVENTORY_ADJ',
          sourceId: id,
          memo: `CSV opening stock valuation: ${name} (${initQty} units)`,
          fxRateMicros: settings.defaultFxRateMicros,
          lines: [
            {
              accountId: 'acc_inventory',
              debitUsdCents: valUsd,
              creditUsdCents: 0,
              debitZigCents: valZig,
              creditZigCents: 0,
              lineMemo: `Opening stock ${sku}`,
            },
            {
              accountId: 'acc_equity',
              debitUsdCents: 0,
              creditUsdCents: valUsd,
              debitZigCents: 0,
              creditZigCents: valZig,
              lineMemo: 'Owner stock contribution (CSV import)',
            },
          ],
        });
        execRun(
          db,
          `INSERT INTO inventory_movements (
            id, item_id, movement_date, movement_type, qty_delta, unit_cost_usd_cents,
            reference_type, reference_id, memo, journal_entry_id
          ) VALUES (?, ?, ?, 'OPENING', ?, ?, 'ITEM', ?, ?, ?)`,
          [
            newId('mov'),
            id,
            todayIso(),
            initQty,
            unitCost,
            id,
            `CSV opening stock for ${name}`,
            jeId,
          ]
        );
      }

      bySku.set(sku, id);
      inserted += 1;
    }

    db.run('COMMIT;');
    return { inserted, updated, skipped };
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}
