export function parseCsvRows(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

export function normalizeCsvDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY (Zimbabwe standard)
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  if (dmyMatch) {
    const p1 = Number(dmyMatch[1]);
    const p2 = Number(dmyMatch[2]);
    const y = dmyMatch[3];
    // If second segment > 12, treat as MM/DD/YYYY; otherwise DD/MM/YYYY
    const day = p2 > 12 ? p2 : p1;
    const month = p2 > 12 ? p1 : p2;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function parseMoneyToCents(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '—') return 0;
  const isParenNegative = /^\(.*\)$/.test(trimmed);
  const cleaned = trimmed
    .replace(/^\((.*)\)$/, '$1')
    .replace(/(USD|ZIG|ZWL|ZWG|\$)/gi, '')
    .replace(/[\s,]/g, '');
  const val = Number.parseFloat(cleaned);
  if (!Number.isFinite(val)) return 0;
  const cents = Math.round(val * 100);
  return isParenNegative ? -Math.abs(cents) : cents;
}

export interface ParsedBankRow {
  txDate: string;
  description: string;
  reference: string;
  amountCents: number;
}

export function parseBankStatementCsv(csvText: string): ParsedBankRow[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least one transaction row.');
  }

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const findCol = (patterns: RegExp[]) =>
    headers.findIndex((h) => patterns.some((re) => re.test(h)));

  const dateIdx = findCol([/^(tx_)?date$/, /transaction\s*date/, /value\s*date/, /posted/]);
  const descIdx = findCol([/^desc/, /narration/, /particulars/, /details/, /memo/]);
  const refIdx = findCol([/^ref/, /reference/, /cheque/, /doc/]);
  const amountIdx = findCol([/^amount/, /^net/, /^value$/]);
  const debitIdx = findCol([/^debit/, /withdrawal/, /paid\s*out/, /money\s*out/, /\bdr\b/]);
  const creditIdx = findCol([/^credit/, /deposit/, /paid\s*in/, /money\s*in/, /\bcr\b/]);

  if (dateIdx < 0) {
    throw new Error('CSV header must include a "Date" column.');
  }
  if (descIdx < 0) {
    throw new Error('CSV header must include a "Description" (or Details/Narration) column.');
  }
  if (amountIdx < 0 && debitIdx < 0 && creditIdx < 0) {
    throw new Error('CSV header must include either an "Amount" column or "Debit"/"Credit" columns.');
  }

  const results: ParsedBankRow[] = [];
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const txDate = normalizeCsvDate(r[dateIdx] ?? '');
    if (!txDate) continue;

    const description = (r[descIdx] ?? '').trim() || 'Bank transaction';
    const reference = refIdx >= 0 ? (r[refIdx] ?? '').trim() : '';

    let amountCents = 0;
    if (amountIdx >= 0 && (r[amountIdx] ?? '').trim() !== '') {
      amountCents = parseMoneyToCents(r[amountIdx] ?? '0');
    } else {
      const credit = creditIdx >= 0 ? Math.abs(parseMoneyToCents(r[creditIdx] ?? '0')) : 0;
      const debit = debitIdx >= 0 ? Math.abs(parseMoneyToCents(r[debitIdx] ?? '0')) : 0;
      amountCents = credit - debit;
    }

    if (amountCents === 0) continue;
    results.push({ txDate, description, reference, amountCents });
  }

  if (results.length === 0) {
    throw new Error('No valid non-zero transactions found in CSV file.');
  }
  return results;
}

export function buildSampleBankCsv(currency: 'USD' | 'ZIG'): string {
  if (currency === 'USD') {
    return [
      'Date,Description,Reference,Debit,Credit',
      '2026-12-05,Cash Receipt from Bulawayo Municipal Clinic,DEP-0644,,195.00',
      '2026-12-05,Fuel purchase for Tegela service callout,FUEL-901,25.00,',
      '2026-12-05,Monthly shop internet & bank fee,NET-12,18.00,',
    ].join('\n');
  }
  return [
    'Date,Description,Reference,Debit,Credit',
    '2026-12-05,TN Cybertech ZiG Transfer — Inv #0644,TN-88412,,6435.00',
    '2026-12-05,ZESA Prepaid Electricity Token,ZESA-441,660.00,',
    '2026-12-05,TN Cybertech Monthly Account Charge,CHG-120,165.00,',
  ].join('\n');
}

export interface ParsedCustomerCsvRow {
  name: string;
  email: string;
  phone: string;
  address: string;
  notes: string;
}

export function parseCustomersCsv(csvText: string): ParsedCustomerCsvRow[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least one customer row.');
  }

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const findCol = (patterns: RegExp[]) =>
    headers.findIndex((h) => patterns.some((re) => re.test(h)));

  const nameIdx = findCol([/^(customer_?|client_?|company_?)?name$/, /^customer$/, /^client$/, /^company$/]);
  const emailIdx = findCol([/^e-?mail/, /email_?address/]);
  const phoneIdx = findCol([/^phone/, /^mobile/, /^tel/, /^whatsapp/, /^contact/]);
  const addressIdx = findCol([/^address/, /^street/, /^location/, /^city/]);
  const notesIdx = findCol([/^note/, /^remark/, /^comment/]);

  if (nameIdx < 0) {
    throw new Error('CSV header must include a "Name" (or "Customer") column.');
  }

  const results: ParsedCustomerCsvRow[] = [];
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const name = (r[nameIdx] ?? '').trim();
    if (!name) continue;
    results.push({
      name,
      email: emailIdx >= 0 ? (r[emailIdx] ?? '').trim() : '',
      phone: phoneIdx >= 0 ? (r[phoneIdx] ?? '').trim() : '',
      address: addressIdx >= 0 ? (r[addressIdx] ?? '').trim() : '',
      notes: notesIdx >= 0 ? (r[notesIdx] ?? '').trim() : '',
    });
  }

  if (results.length === 0) {
    throw new Error('No valid customer rows found in CSV.');
  }
  return results;
}

export function buildSampleCustomersCsv(): string {
  return [
    'Name,Email,Phone,Address,Notes',
    'MATABELELAND TELECOMS (PVT) LTD,accounts@mattelecom.co.zw,+263 29 2248910,"14 Fife Street, Bulawayo",Net 14 corporate account',
    'MPILO CENTRAL HOSPITAL,procurement@mpilo.org.zw,+263 29 2212011,"Vera Road, Mzilikazi, Bulawayo",PBX & handset support',
    'ZIMBABWE RAILWAYS CLINIC,billing@nrzclinic.co.zw,0772 418 990,"9th Avenue Extension, Bulawayo",Walk-in & hardware orders',
  ].join('\n');
}

export interface ParsedItemCsvRow {
  sku: string;
  name: string;
  description: string;
  itemType: 'PRODUCT' | 'SERVICE';
  unitCostUsdCents: number;
  unitPriceUsdCents: number;
  stockQty: number;
  reorderLevel: number;
}

export function parseItemsCsv(csvText: string): ParsedItemCsvRow[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least one catalog item row.');
  }

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const findCol = (patterns: RegExp[]) =>
    headers.findIndex((h) => patterns.some((re) => re.test(h)));

  const skuIdx = findCol([/^sku$/, /^item_?code$/, /^code$/]);
  const nameIdx = findCol([/^(item_?)?name$/, /^title$/, /^product$/]);
  const descIdx = findCol([/^desc/, /^details/]);
  const typeIdx = findCol([/^(item_?)?type$/, /^category$/]);
  const costIdx = findCol([/unit_?cost/, /^cost/, /buy_?price/, /wac/]);
  const priceIdx = findCol([/unit_?price/, /sell_?price/, /^price$/, /^rate$/]);
  const qtyIdx = findCol([/opening_?qty/, /^stock/, /^qty$/, /quantity/, /on_?hand/]);
  const reorderIdx = findCol([/reorder/, /min_?stock/, /alert/]);

  if (skuIdx < 0 || nameIdx < 0) {
    throw new Error('CSV header must include "SKU" and "Name" columns.');
  }

  const results: ParsedItemCsvRow[] = [];
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const sku = (r[skuIdx] ?? '').trim().toUpperCase();
    const name = (r[nameIdx] ?? '').trim();
    if (!sku || !name) continue;

    const rawType = typeIdx >= 0 ? (r[typeIdx] ?? '').trim().toUpperCase() : 'PRODUCT';
    const itemType: 'PRODUCT' | 'SERVICE' =
      rawType.includes('SERV') || rawType.includes('LABO') ? 'SERVICE' : 'PRODUCT';

    const unitCostUsdCents =
      costIdx >= 0 ? Math.max(0, parseMoneyToCents(r[costIdx] ?? '0')) : 0;
    const unitPriceUsdCents =
      priceIdx >= 0 ? Math.max(0, parseMoneyToCents(r[priceIdx] ?? '0')) : 0;
    const rawQty = qtyIdx >= 0 ? Number.parseFloat((r[qtyIdx] ?? '0').replace(/,/g, '')) : 0;
    const rawReorder =
      reorderIdx >= 0 ? Number.parseFloat((r[reorderIdx] ?? '5').replace(/,/g, '')) : 5;

    results.push({
      sku,
      name,
      description: descIdx >= 0 ? (r[descIdx] ?? '').trim() : '',
      itemType,
      unitCostUsdCents: itemType === 'SERVICE' ? 0 : unitCostUsdCents,
      unitPriceUsdCents,
      stockQty: itemType === 'SERVICE' || !Number.isFinite(rawQty) ? 0 : Math.max(0, Math.round(rawQty)),
      reorderLevel: Number.isFinite(rawReorder) ? Math.max(0, Math.round(rawReorder)) : 5,
    });
  }

  if (results.length === 0) {
    throw new Error('No valid catalog items found in CSV.');
  }
  return results;
}

export function buildSampleItemsCsv(): string {
  return [
    'SKU,Name,Description,Type,Unit Cost USD,Unit Price USD,Opening Qty,Reorder Level',
    'HW-VOIP-GW,Grandstream 4-Port FXS Gateway,VoIP analog gateway for legacy PABX trunks,PRODUCT,95.00,145.00,6,2',
    'HW-CAT6-BOX,CAT6 UTP Network Cable (305m Box),Pure copper indoor structured cabling box,PRODUCT,68.00,110.00,8,3',
    'SVC-PABX-AUDIT,Annual PABX & Network Audit,On-site diagnostic and firmware tune-up,SERVICE,0.00,85.00,0,0',
  ].join('\n');
}
