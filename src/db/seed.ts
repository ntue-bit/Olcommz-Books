import type { Database } from 'sql.js';
import { execRun } from './schema.ts';
import { usdCentsToZigCents } from '../utils/currency.ts';

export function seedOlcommzDatabase(db: Database): void {
  const defaultFx = 33_000_000; // 1 USD = 33 ZIG
  const now = '2026-12-04T09:00:00.000Z';

  db.run('BEGIN IMMEDIATE;');
  try {
    // 1. Organization settings matching Invoice #0644 verbatim
    execRun(
      db,
      `INSERT INTO organization_settings (
        id, company_name, bpn_number, address_line_1, address_line_2, country,
        phone, mobile, website,
        bank_title, bank_name, bank_branch, bank_city, bank_account_name, bank_account_number,
        cash_payment_note, tagline, default_fx_rate_micros,
        next_estimate_num, next_invoice_num, next_receipt_num
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        1,
        'OLCOMMZ INTERNATIONAL',
        'BPN# 0200243362',
        '8 Albany Rd, Tegela',
        'Bulawayo, Bulawayo 00263',
        'Zimbabwe',
        '+263292202031',
        '0777765520',
        'olcommz-international.bitrix24.site',
        'Banking Details ZIG ACCOUNT',
        'BANK: TN CYBERTECH BANK',
        'BAMBANANI CENTRE',
        'BULAWAYO',
        'ACC NAME: OLCOMMZ INTERNATIONAL',
        'ACC # 1036889687',
        'USD PAYMENT IS IN CASH',
        'Your One Stop all Communications Shop. IP-TECH REDEFINED',
        defaultFx,
        101,
        645,
        301,
      ]
    );

    // 2. Chart of Accounts
    const accounts: Array<[string, string, string, string, string, string, number]> = [
      ['acc_cash_usd', '1000', 'Cash on Hand (USD)', 'ASSET', 'DEBIT', 'USD', 1],
      ['acc_bank_zig', '1010', 'TN Cybertech Bank (ZiG)', 'ASSET', 'DEBIT', 'ZIG', 1],
      ['acc_ar', '1200', 'Accounts Receivable', 'ASSET', 'DEBIT', 'MULTI', 1],
      ['acc_inventory', '1300', 'Inventory Asset', 'ASSET', 'DEBIT', 'USD', 1],
      ['acc_ap', '2000', 'Accounts Payable', 'LIABILITY', 'CREDIT', 'MULTI', 1],
      ['acc_equity', '3000', "Owner's Equity", 'EQUITY', 'CREDIT', 'USD', 1],
      ['acc_sales', '4000', 'Services & Callout Revenue', 'INCOME', 'CREDIT', 'MULTI', 1],
      ['acc_hw_sales', '4100', 'Hardware Sales Revenue', 'INCOME', 'CREDIT', 'MULTI', 1],
      ['acc_cogs', '5000', 'Cost of Goods Sold', 'COGS', 'DEBIT', 'USD', 1],
      ['acc_fuel', '6100', 'Transport & Callout Fuel', 'EXPENSE', 'DEBIT', 'MULTI', 1],
      ['acc_utilities', '6200', 'Utilities & Telecoms', 'EXPENSE', 'DEBIT', 'MULTI', 1],
      ['acc_supplies', '6300', 'Shop & Office Supplies', 'EXPENSE', 'DEBIT', 'MULTI', 1],
      ['acc_fx', '7100', 'Realized FX Gain/Loss', 'FX', 'CREDIT', 'MULTI', 1],
    ];

    for (const acc of accounts) {
      execRun(
        db,
        `INSERT INTO accounts (id, code, name, type, normal_balance, currency_code, is_system)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        acc
      );
    }

    // 3. Catalog & Perpetual Inventory Items
    const items: Array<[string, string, string, string, string, number, number, number, number, string, string, string]> = [
      ['item_callout', 'SVC-CALLOUT', 'CALLOUT FEE EXTS DOWN', 'On-site PBX & extension diagnostic callout', 'SERVICE', 0, 2500, 0, 0, 'acc_sales', 'acc_cogs', 'acc_inventory'],
      ['item_coiled', 'HW-CABLE-COIL', 'COILED CABLE', 'Heavy-duty handset coiled cord replacement', 'PRODUCT', 450, 1000, 24, 8, 'acc_hw_sales', 'acc_cogs', 'acc_inventory'],
      ['item_handset', 'HW-HANDSET', 'DESKTOP HANDSET', 'Enterprise IP/analog desktop telephone handset', 'PRODUCT', 1800, 3500, 14, 5, 'acc_hw_sales', 'acc_cogs', 'acc_inventory'],
      ['item_rj11', 'HW-RJ11', 'RJ 11 SOCKET', 'Wall-mount RJ11 modular telephone jack', 'PRODUCT', 320, 1000, 32, 10, 'acc_hw_sales', 'acc_cogs', 'acc_inventory'],
      ['item_repair', 'SVC-REPAIR', 'REPAIRS TO BROKEN CABLE', 'Structured telephone cable termination & repair', 'SERVICE', 0, 1000, 0, 0, 'acc_sales', 'acc_cogs', 'acc_inventory'],
    ];

    for (const it of items) {
      execRun(
        db,
        `INSERT INTO items (
          id, sku, name, description, item_type,
          unit_cost_usd_cents, unit_price_usd_cents, stock_qty, reorder_level,
          income_account_id, cogs_account_id, asset_account_id, active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        it
      );
    }

    // 4. Customers & Vendors
    execRun(
      db,
      `INSERT INTO customers (id, name, email, phone, address, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        'cust_baines',
        'BAINES JUNIOR SCHOOL',
        'bainesjuniourschool@gmail.com',
        '',
        'Bulawayo, Zimbabwe',
        'School campus extensions & classroom handsets',
        now,
      ]
    );
    execRun(
      db,
      `INSERT INTO customers (id, name, email, phone, address, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        'cust_tegela',
        'TEGELA HARDWARE SUPPLIES',
        'accounts@tegelahardware.co.zw',
        '+263 29 224 1180',
        '14 Fife Street, Bulawayo',
        'Commercial intercom & reception desk account',
        now,
      ]
    );
    execRun(
      db,
      `INSERT INTO vendors (id, name, email, phone, address, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        'vend_telone',
        'TELONE & TELECOM WHOLESALE',
        'billing@telone.co.zw',
        '+263 29 220 0100',
        'Main Street, Bulawayo',
        'Primary telecom hardware & line vendor',
        now,
      ]
    );

    // 5. Opening Balance Journal Entry (Cash USD $500, Bank ZiG 16,500 = $500, Opening Inventory before Invoice #0644 = $513.80)
    // Opening stock before #0644: 26 coiled ($117.00) + 16 handsets ($288.00) + 34 RJ11 ($108.80) = $513.80 (51,380 cents)
    const openUsdTotal = 50_000 + 50_000 + 51_380; // 151,380 cents
    const openZigTotal = usdCentsToZigCents(openUsdTotal, defaultFx);
    const openCashZig = usdCentsToZigCents(50_000, defaultFx);
    const openBankZig = usdCentsToZigCents(50_000, defaultFx);
    const openInvZig = usdCentsToZigCents(51_380, defaultFx);

    execRun(
      db,
      `INSERT INTO journal_entries (id, entry_number, entry_date, source_type, source_id, memo, fx_rate_micros, reversed_entry_id, reconciled, created_at)
       VALUES (?, ?, ?, 'OPENING', NULL, ?, ?, NULL, 1, ?)`,
      ['je_open', 'JE-0001', '2026-12-01', 'Opening capital, cash float & initial hardware inventory', defaultFx, now]
    );

    const openLines: Array<[string, string, string, number, number, number, number, string]> = [
      ['jl_open_1', 'je_open', 'acc_cash_usd', 50_000, 0, openCashZig, 0, 'Opening USD cash drawer'],
      ['jl_open_2', 'je_open', 'acc_bank_zig', 50_000, 0, openBankZig, 0, 'Opening TN Cybertech Bank ZiG balance'],
      ['jl_open_3', 'je_open', 'acc_inventory', 51_380, 0, openInvZig, 0, 'Opening stock valuation (76 units)'],
      ['jl_open_4', 'je_open', 'acc_equity', 0, openUsdTotal, 0, openZigTotal, "Owner's initial equity"],
    ];
    for (const l of openLines) {
      execRun(
        db,
        `INSERT INTO journal_lines (id, journal_entry_id, account_id, debit_usd_cents, credit_usd_cents, debit_zig_cents, credit_zig_cents, line_memo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        l
      );
    }

    // Opening inventory movements
    const openMovements: Array<[string, string, number, number, string]> = [
      ['mov_open_1', 'item_coiled', 26, 450, 'Opening stock count: Coiled Cable'],
      ['mov_open_2', 'item_handset', 16, 1800, 'Opening stock count: Desktop Handset'],
      ['mov_open_3', 'item_rj11', 34, 320, 'Opening stock count: RJ 11 Socket'],
    ];
    for (const m of openMovements) {
      execRun(
        db,
        `INSERT INTO inventory_movements (id, item_id, movement_date, movement_type, qty_delta, unit_cost_usd_cents, reference_type, reference_id, memo, journal_entry_id)
         VALUES (?, ?, '2026-12-01', 'OPENING', ?, ?, 'OPENING', NULL, ?, 'je_open')`,
        m
      );
    }

    // 6. Exact Reference Invoice #0644 (BAINES JUNIOR SCHOOL, December 4, 2026)
    const invTotalUsd = 14_500;
    const invTotalZig = 478_500;
    const svcRevZig = usdCentsToZigCents(3500, defaultFx);
    const hwRevZig = usdCentsToZigCents(11000, defaultFx);
    const cogsUsd = 5140; // 2*450 + 2*1800 + 2*320
    const cogsZig = usdCentsToZigCents(cogsUsd, defaultFx);

    // Insert journal entry first so invoices.journal_entry_id FK is satisfied
    execRun(
      db,
      `INSERT INTO journal_entries (id, entry_number, entry_date, source_type, source_id, memo, fx_rate_micros, reversed_entry_id, reconciled, created_at)
       VALUES ('je_inv_0644', 'JE-0002', '2026-12-04', 'INVOICE', 'inv_0644', 'Invoice #0644 — BAINES JUNIOR SCHOOL', ?, NULL, 0, ?)`,
      [defaultFx, now]
    );
    const invJeLines: Array<[string, string, number, number, number, number, string]> = [
      ['jl_inv_1', 'acc_ar', 14500, 0, invTotalZig, 0, 'Receivable from BAINES JUNIOR SCHOOL'],
      ['jl_inv_2', 'acc_sales', 0, 3500, 0, svcRevZig, 'Callout & cable repair services'],
      ['jl_inv_3', 'acc_hw_sales', 0, 11000, 0, hwRevZig, 'Handsets, coiled cables & RJ11 sockets'],
      ['jl_inv_4', 'acc_cogs', cogsUsd, 0, cogsZig, 0, 'Inventory COGS for Invoice #0644'],
      ['jl_inv_5', 'acc_inventory', 0, cogsUsd, 0, cogsZig, 'Stock deduction for Invoice #0644'],
    ];
    for (const jl of invJeLines) {
      execRun(
        db,
        `INSERT INTO journal_lines (id, journal_entry_id, account_id, debit_usd_cents, credit_usd_cents, debit_zig_cents, credit_zig_cents, line_memo)
         VALUES (?, 'je_inv_0644', ?, ?, ?, ?, ?, ?)`,
        jl
      );
    }

    execRun(
      db,
      `INSERT INTO invoices (
        id, invoice_number, customer_id, estimate_id, issue_date, due_date, fx_rate_micros,
        status, total_usd_cents, total_zig_cents, paid_usd_cents, paid_zig_cents, notes, journal_entry_id, created_at
      ) VALUES (?, '0644', 'cust_baines', NULL, '2026-12-04', '2026-12-04', ?, 'SENT', ?, ?, 0, 0, '', 'je_inv_0644', ?)`,
      ['inv_0644', defaultFx, invTotalUsd, invTotalZig, now]
    );

    const inv0644Lines: Array<[string, string, string | null, string, number, number, number, number, number, number]> = [
      ['invl_1', 'inv_0644', 'item_callout', 'CALLOUT FEE EXTS DOWN', 1, 2500, 82500, 2500, 82500, 0],
      ['invl_2', 'inv_0644', 'item_coiled', "COILED CABLE HEAD'S OFFICE", 1, 1000, 33000, 1000, 33000, 1],
      ['invl_3', 'inv_0644', 'item_coiled', 'COILED CABLE RECEPTION', 1, 1000, 33000, 1000, 33000, 2],
      ['invl_4', 'inv_0644', 'item_handset', 'DESKTOP HANDSET\nCLASSROOM 21', 1, 3500, 115500, 3500, 115500, 3],
      ['invl_5', 'inv_0644', 'item_rj11', 'RJ 11 SOCKET CLASSROOM 21', 1, 1000, 33000, 1000, 33000, 4],
      ['invl_6', 'inv_0644', 'item_repair', 'REPAIRS TO BROKEN CABLE\nCLASSROOM 21', 1, 1000, 33000, 1000, 33000, 5],
      ['invl_7', 'inv_0644', 'item_handset', 'DESKTOP HANDSET\nCLASSROOM 41', 1, 3500, 115500, 3500, 115500, 6],
      ['invl_8', 'inv_0644', 'item_rj11', 'RJ 11 SOCKET CLASSROOM 41', 1, 1000, 33000, 1000, 33000, 7],
    ];
    for (const line of inv0644Lines) {
      execRun(
        db,
        `INSERT INTO invoice_lines (
          id, invoice_id, item_id, description, quantity,
          unit_price_usd_cents, unit_price_zig_cents, amount_usd_cents, amount_zig_cents, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        line
      );
    }

    // Inventory sale movements for Invoice #0644 (stock_qty in items table is already 24, 14, 32)
    const saleMovements: Array<[string, string, number, number, string]> = [
      ['mov_sale_1', 'item_coiled', -2, 450, 'Invoice #0644 (Head Office & Reception)'],
      ['mov_sale_2', 'item_handset', -2, 1800, 'Invoice #0644 (Classrooms 21 & 41)'],
      ['mov_sale_3', 'item_rj11', -2, 320, 'Invoice #0644 (Classrooms 21 & 41)'],
    ];
    for (const sm of saleMovements) {
      execRun(
        db,
        `INSERT INTO inventory_movements (id, item_id, movement_date, movement_type, qty_delta, unit_cost_usd_cents, reference_type, reference_id, memo, journal_entry_id)
         VALUES (?, ?, '2026-12-04', 'SALE', ?, ?, 'INVOICE', 'inv_0644', ?, 'je_inv_0644')`,
        sm
      );
    }

    // 7. Sample Estimate #0100 (Ready for 1-click conversion)
    execRun(
      db,
      `INSERT INTO estimates (
        id, estimate_number, customer_id, issue_date, valid_until, fx_rate_micros,
        status, total_usd_cents, total_zig_cents, notes, converted_invoice_id, created_at
      ) VALUES ('est_0100', '0100', 'cust_tegela', '2026-12-03', '2026-12-17', ?, 'SENT', 9500, ?, 'Includes installation & testing of reception extension.', NULL, ?)`,
      [defaultFx, usdCentsToZigCents(9500, defaultFx), now]
    );
    const estLines: Array<[string, string, string, number, number, number, number, number, number]> = [
      ['estl_1', 'item_callout', 'CALLOUT FEE EXTS DOWN', 1, 2500, 82500, 2500, 82500, 0],
      ['estl_2', 'item_handset', 'DESKTOP HANDSET\nFRONT RECEPTION', 2, 3500, 115500, 7000, 231000, 1],
    ];
    for (const el of estLines) {
      execRun(
        db,
        `INSERT INTO estimate_lines (
          id, estimate_id, item_id, description, quantity,
          unit_price_usd_cents, unit_price_zig_cents, amount_usd_cents, amount_zig_cents, sort_order
        ) VALUES (?, 'est_0100', ?, ?, ?, ?, ?, ?, ?, ?)`,
        el
      );
    }

    // 8. Sample Paid Expense (Callout Fuel $20.00 paid from USD Cash)
    const expUsd = 2000;
    const expZig = usdCentsToZigCents(expUsd, defaultFx);
    execRun(
      db,
      `INSERT INTO journal_entries (id, entry_number, entry_date, source_type, source_id, memo, fx_rate_micros, reversed_entry_id, reconciled, created_at)
       VALUES ('je_exp_1', 'JE-0003', '2026-12-04', 'EXPENSE', 'exp_001', 'Technician callout fuel — Baines Campus trip', ?, NULL, 1, ?)`,
      [defaultFx, now]
    );
    execRun(
      db,
      `INSERT INTO journal_lines (id, journal_entry_id, account_id, debit_usd_cents, credit_usd_cents, debit_zig_cents, credit_zig_cents, line_memo)
       VALUES ('jl_exp_1', 'je_exp_1', 'acc_fuel', ?, 0, ?, 0, 'Fuel expense')`,
      [expUsd, expZig]
    );
    execRun(
      db,
      `INSERT INTO journal_lines (id, journal_entry_id, account_id, debit_usd_cents, credit_usd_cents, debit_zig_cents, credit_zig_cents, line_memo)
       VALUES ('jl_exp_2', 'je_exp_1', 'acc_cash_usd', 0, ?, 0, ?, 'Paid in USD cash')`,
      [expUsd, expZig]
    );
    execRun(
      db,
      `INSERT INTO expenses (
        id, vendor_id, expense_date, category_account_id, payment_account_id,
        currency_code, fx_rate_micros, amount_usd_cents, amount_zig_cents,
        status, reference, description, journal_entry_id, created_at
      ) VALUES ('exp_001', NULL, '2026-12-04', 'acc_fuel', 'acc_cash_usd', 'USD', ?, ?, ?, 'PAID', 'CASH-0412', 'Technician callout fuel — Baines Campus trip', 'je_exp_1', ?)`,
      [defaultFx, expUsd, expZig, now]
    );

    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}
