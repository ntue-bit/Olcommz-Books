export type AccountType =
  | 'ASSET'
  | 'LIABILITY'
  | 'EQUITY'
  | 'INCOME'
  | 'COGS'
  | 'EXPENSE'
  | 'FX';

export type NormalBalance = 'DEBIT' | 'CREDIT';
export type ItemType = 'PRODUCT' | 'SERVICE';
export type EstimateStatus = 'DRAFT' | 'SENT' | 'ACCEPTED' | 'CONVERTED' | 'DECLINED';
export type InvoiceStatus = 'DRAFT' | 'SENT' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'VOID';
export type PaymentMethod = 'USD_CASH' | 'ZIG_BANK';
export type ExpenseStatus = 'PAID' | 'UNPAID';
export type JournalSourceType =
  | 'OPENING'
  | 'INVOICE'
  | 'RECEIPT'
  | 'EXPENSE'
  | 'BILL_PAYMENT'
  | 'INVENTORY_RESTOCK'
  | 'INVENTORY_ADJ'
  | 'MANUAL'
  | 'REVERSAL';

export interface OrganizationSettings {
  id: number;
  companyName: string;
  bpnNumber: string;
  addressLine1: string;
  addressLine2: string;
  country: string;
  phone: string;
  mobile: string;
  website: string;
  bankTitle: string;
  bankName: string;
  bankBranch: string;
  bankCity: string;
  bankAccountName: string;
  bankAccountNumber: string;
  cashPaymentNote: string;
  tagline: string;
  defaultFxRateMicros: number; // e.g., 33_000_000 for 1 USD = 33 ZiG
  nextEstimateNum: number;
  nextInvoiceNum: number;
  nextReceiptNum: number;
  nextCreditNoteNum?: number;
  nextPoNum?: number;
}

export interface Account {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  normalBalance: NormalBalance;
  currencyCode: 'USD' | 'ZIG' | 'MULTI';
  isSystem: boolean;
}

export interface AccountWithBalance extends Account {
  debitUsdCents: number;
  creditUsdCents: number;
  debitZigCents: number;
  creditZigCents: number;
  balanceUsdCents: number;
  balanceZigCents: number;
}

export interface JournalEntry {
  id: string;
  entryNumber: string;
  entryDate: string;
  sourceType: JournalSourceType;
  sourceId: string | null;
  memo: string;
  fxRateMicros: number;
  reversedEntryId: string | null;
  reconciled: boolean;
  createdAt: string;
  lines: JournalLine[];
}

export interface JournalLine {
  id: string;
  journalEntryId: string;
  accountId: string;
  accountCode?: string;
  accountName?: string;
  accountType?: AccountType;
  debitUsdCents: number;
  creditUsdCents: number;
  debitZigCents: number;
  creditZigCents: number;
  lineMemo: string;
}

export interface Item {
  id: string;
  sku: string;
  name: string;
  description: string;
  itemType: ItemType;
  unitCostUsdCents: number;
  unitPriceUsdCents: number;
  stockQty: number;
  reorderLevel: number;
  incomeAccountId: string;
  cogsAccountId: string;
  assetAccountId: string;
  active: boolean;
}

export interface InventoryMovement {
  id: string;
  itemId: string;
  itemName?: string;
  sku?: string;
  movementDate: string;
  movementType: 'OPENING' | 'PURCHASE' | 'SALE' | 'ADJUSTMENT' | 'VOID_RETURN';
  qtyDelta: number;
  unitCostUsdCents: number;
  referenceType: string;
  referenceId: string | null;
  memo: string;
  journalEntryId: string | null;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  notes: string;
  createdAt: string;
  outstandingUsdCents?: number;
  billedUsdCents?: number;
}

export interface Vendor {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  notes: string;
  createdAt: string;
  totalSpentUsdCents?: number;
  unpaidUsdCents?: number;
}

export interface DocumentLine {
  id: string;
  itemId: string | null;
  description: string;
  quantity: number;
  unitPriceUsdCents: number;
  unitPriceZigCents: number;
  amountUsdCents: number;
  amountZigCents: number;
  sortOrder: number;
}

export interface Estimate {
  id: string;
  estimateNumber: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  issueDate: string;
  validUntil: string;
  fxRateMicros: number;
  status: EstimateStatus;
  totalUsdCents: number;
  totalZigCents: number;
  notes: string;
  convertedInvoiceId: string | null;
  createdAt: string;
  lines: DocumentLine[];
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  estimateId: string | null;
  issueDate: string;
  dueDate: string;
  fxRateMicros: number;
  status: InvoiceStatus;
  totalUsdCents: number;
  totalZigCents: number;
  paidUsdCents: number;
  paidZigCents: number;
  creditedUsdCents?: number;
  creditedZigCents?: number;
  notes: string;
  journalEntryId: string | null;
  createdAt: string;
  lines: DocumentLine[];
}

export interface CreditNoteLine {
  id: string;
  itemId: string | null;
  description: string;
  quantity: number;
  unitPriceUsdCents: number;
  unitPriceZigCents: number;
  amountUsdCents: number;
  amountZigCents: number;
  restocked: boolean;
  sortOrder: number;
}

export interface CreditNote {
  id: string;
  creditNoteNumber: string;
  invoiceId: string;
  invoiceNumber?: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  issueDate: string;
  fxRateMicros: number;
  reason: string;
  restockItems: boolean;
  totalUsdCents: number;
  totalZigCents: number;
  journalEntryId: string | null;
  createdAt: string;
  lines: CreditNoteLine[];
}

export interface Receipt {
  id: string;
  receiptNumber: string;
  invoiceId: string;
  invoiceNumber?: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  depositAccountId: string;
  depositAccountName?: string;
  fxRateMicros: number;
  amountPaidUsdCents: number;
  amountPaidZigCents: number;
  settledInvoiceUsdCents: number;
  fxGainLossUsdCents: number;
  notes: string;
  journalEntryId: string | null;
  createdAt: string;
  invoiceLines?: DocumentLine[];
  invoiceTotalUsdCents?: number;
  invoicePaidUsdCents?: number;
}

export interface Expense {
  id: string;
  vendorId: string | null;
  vendorName?: string;
  expenseDate: string;
  categoryAccountId: string;
  categoryAccountName?: string;
  paymentAccountId: string;
  paymentAccountName?: string;
  currencyCode: 'USD' | 'ZIG';
  fxRateMicros: number;
  amountUsdCents: number;
  amountZigCents: number;
  status: ExpenseStatus;
  reference: string;
  description: string;
  journalEntryId: string | null;
  createdAt: string;
}

export interface ReportLine {
  accountId: string;
  code: string;
  name: string;
  type: AccountType;
  amountUsdCents: number;
  amountZigCents: number;
}

export interface ProfitAndLossReport {
  startDate: string;
  endDate: string;
  basis: 'ACCRUAL' | 'CASH';
  incomeLines: ReportLine[];
  cogsLines: ReportLine[];
  expenseLines: ReportLine[];
  fxLines: ReportLine[];
  totalIncomeUsdCents: number;
  totalCogsUsdCents: number;
  grossProfitUsdCents: number;
  totalExpensesUsdCents: number;
  netFxUsdCents: number;
  netProfitUsdCents: number;
  totalIncomeZigCents: number;
  totalCogsZigCents: number;
  grossProfitZigCents: number;
  totalExpensesZigCents: number;
  netFxZigCents: number;
  netProfitZigCents: number;
}

export interface BalanceSheetReport {
  asOfDate: string;
  assetLines: ReportLine[];
  liabilityLines: ReportLine[];
  equityLines: ReportLine[];
  netIncomeUsdCents: number;
  netIncomeZigCents: number;
  totalAssetsUsdCents: number;
  totalLiabilitiesUsdCents: number;
  totalEquityUsdCents: number;
  totalAssetsZigCents: number;
  totalLiabilitiesZigCents: number;
  totalEquityZigCents: number;
}

export interface TrialBalanceRow {
  accountId: string;
  code: string;
  name: string;
  type: AccountType;
  debitUsdCents: number;
  creditUsdCents: number;
  debitZigCents: number;
  creditZigCents: number;
}

export interface CashFlowReport {
  startDate: string;
  endDate: string;
  cashInflowsUsdCents: number;
  cashOutflowsUsdCents: number;
  netCashFlowUsdCents: number;
  cashInflowsZigCents: number;
  cashOutflowsZigCents: number;
  netCashFlowZigCents: number;
  usdCashEndingCents: number;
  zigBankEndingCents: number;
  movements: Array<{
    date: string;
    accountName: string;
    memo: string;
    sourceType: JournalSourceType;
    inflowUsdCents: number;
    outflowUsdCents: number;
    inflowZigCents: number;
    outflowZigCents: number;
  }>;
}

export type ResetMode = 'COMPLETE_BLANK' | 'CUSTOM_DATE' | 'REFERENCE_DEMO';

export interface ResetElements {
  invoices: boolean;
  estimates: boolean;
  receipts: boolean;
  expenses: boolean;
  inventory: boolean;
  customers: boolean;
  vendors: boolean;
  journalEntries: boolean;
  documentNumbers: boolean;
  settings: boolean;
}

export interface ResetOptions {
  mode: ResetMode;
  startDate?: string;
  endDate?: string;
  elements: ResetElements;
}

export interface ResetCounts {
  invoices: number;
  estimates: number;
  receipts: number;
  expenses: number;
  inventory: number;
  customers: number;
  vendors: number;
  journalEntries: number;
}

export interface ResetResult {
  deleted: ResetCounts;
  mode: ResetMode;
}

export interface StatementLine {
  id: string;
  date: string;
  type: 'INVOICE' | 'RECEIPT' | 'CREDIT_NOTE';
  reference: string;
  description: string;
  debitUsdCents: number;
  creditUsdCents: number;
  debitZigCents: number;
  creditZigCents: number;
  runningBalanceUsdCents: number;
  runningBalanceZigCents: number;
}

export interface UnpaidInvoiceSummary {
  invoiceId: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  status: InvoiceStatus;
  daysOverdue: number;
  totalUsdCents: number;
  totalZigCents: number;
  paidUsdCents: number;
  creditedUsdCents: number;
  balanceDueUsdCents: number;
  balanceDueZigCents: number;
}

export interface CustomerStatement {
  customer: Customer;
  startDate: string;
  endDate: string;
  openingBalanceUsdCents: number;
  openingBalanceZigCents: number;
  totalInvoicedUsdCents: number;
  totalInvoicedZigCents: number;
  totalCreditedUsdCents: number;
  totalCreditedZigCents: number;
  closingBalanceUsdCents: number;
  closingBalanceZigCents: number;
  unpaidInvoices: UnpaidInvoiceSummary[];
  totalUnpaidUsdCents: number;
  totalUnpaidZigCents: number;
  lines: StatementLine[];
}

export interface AgingBuckets {
  currentUsdCents: number;
  days1to30UsdCents: number;
  days31to60UsdCents: number;
  days61to90UsdCents: number;
  days90PlusUsdCents: number;
  totalUsdCents: number;
  totalZigCents: number;
}

export interface AgingItemDetail {
  id: string;
  reference: string;
  date: string;
  dueDate: string;
  daysPastDue: number;
  bucket: 'current' | '1_30' | '31_60' | '61_90' | '90_plus';
  balanceUsdCents: number;
  balanceZigCents: number;
}

export interface AgingPartyRow {
  partyId: string;
  partyName: string;
  partyEmail: string;
  buckets: AgingBuckets;
  items: AgingItemDetail[];
}

export interface AgingReport {
  asOfDate: string;
  arRows: AgingPartyRow[];
  arTotals: AgingBuckets;
  apRows: AgingPartyRow[];
  apTotals: AgingBuckets;
}

export type BankTransactionStatus = 'UNMATCHED' | 'MATCHED' | 'IGNORED';

export interface BankTransaction {
  id: string;
  accountId: string;
  accountName?: string;
  txDate: string;
  description: string;
  reference: string;
  amountCents: number;
  status: BankTransactionStatus;
  matchedJournalEntryId: string | null;
  matchedEntryNumber?: string | null;
  importedAt: string;
}

export interface BankMatchSuggestion {
  kind: 'JOURNAL' | 'INVOICE' | 'BILL';
  id: string;
  label: string;
  date: string;
  amountCents: number;
  score: number;
}

export type RecurringFrequency = 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUALLY';

export interface RecurringInvoiceLine {
  id: string;
  itemId: string | null;
  description: string;
  quantity: number;
  unitPriceUsdCents: number;
  unitPriceZigCents: number;
  amountUsdCents: number;
  amountZigCents: number;
  sortOrder: number;
}

export interface RecurringInvoice {
  id: string;
  title: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  frequency: RecurringFrequency;
  startDate: string;
  nextRunDate: string;
  paymentTermsDays: number;
  autoPost: boolean;
  active: boolean;
  fxRateMicros: number;
  totalUsdCents: number;
  totalZigCents: number;
  notes: string;
  lastGeneratedAt: string | null;
  createdAt: string;
  lines: RecurringInvoiceLine[];
}

export type PurchaseOrderStatus = 'DRAFT' | 'SENT' | 'RECEIVED' | 'CANCELLED';

export interface PurchaseOrderLine {
  id: string;
  itemId: string | null;
  description: string;
  quantity: number;
  unitCostUsdCents: number;
  unitCostZigCents: number;
  amountUsdCents: number;
  amountZigCents: number;
  sortOrder: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  vendorId: string;
  vendorName?: string;
  vendorEmail?: string;
  orderDate: string;
  expectedDate: string;
  status: PurchaseOrderStatus;
  fxRateMicros: number;
  totalUsdCents: number;
  totalZigCents: number;
  notes: string;
  receivedDate: string | null;
  expenseId: string | null;
  journalEntryId: string | null;
  createdAt: string;
  lines: PurchaseOrderLine[];
}





