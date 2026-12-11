import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CalendarClock,
  CreditCard,
  Eye,
  FileSpreadsheet,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  convertEstimateToInvoice,
  deleteRecurringInvoice,
  generateInvoiceFromRecurring,
  postDraftInvoice,
  runDueRecurringInvoices,
  saveCustomer,
  toggleRecurringInvoiceActive,
  voidInvoice,
} from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import type {
  CreditNote,
  Customer,
  Estimate,
  Invoice,
  Receipt,
  RecurringInvoice,
} from '../types/accounting.ts';
import { formatShortDate, formatUsd, formatZig, todayIso } from '../utils/currency.ts';
import type { ViewableDoc } from '../components/DocumentViewerModal.tsx';
import { CustomerStatementModal } from '../components/CustomerStatementModal.tsx';
import { CreditNoteModal } from '../components/CreditNoteModal.tsx';
import { RecurringInvoiceModal } from '../components/RecurringInvoiceModal.tsx';
import { CsvBulkImportModal } from '../components/CsvBulkImportModal.tsx';

export type SalesSubTab =
  | 'invoices'
  | 'estimates'
  | 'receipts'
  | 'credit_notes'
  | 'recurring'
  | 'customers';

interface SalesViewProps {
  initialSubTab?: SalesSubTab;
  initialSearch?: string;
  onNewInvoice: () => void;
  onEditInvoice: (inv: Invoice) => void;
  onNewEstimate: () => void;
  onEditEstimate: (est: Estimate) => void;
  onPreviewDocument: (doc: ViewableDoc) => void;
  onRecordPayment: (inv: Invoice) => void;
}

export function SalesView({
  initialSubTab,
  initialSearch,
  onNewInvoice,
  onEditInvoice,
  onNewEstimate,
  onEditEstimate,
  onPreviewDocument,
  onRecordPayment,
}: SalesViewProps) {
  const { data, mutate } = useBooks();
  const [subTab, setSubTab] = useState<SalesSubTab>(initialSubTab ?? 'invoices');
  const [search, setSearch] = useState(initialSearch ?? '');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  React.useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  React.useEffect(() => {
    if (initialSearch !== undefined) setSearch(initialSearch);
  }, [initialSearch]);
  const [customerModal, setCustomerModal] = useState<Customer | null | 'NEW'>(null);
  const [custForm, setCustForm] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    notes: '',
  });
  const [statementCustomerId, setStatementCustomerId] = useState<string | null>(null);
  const [creditInvoice, setCreditInvoice] = useState<Invoice | null>(null);
  const [recurringModal, setRecurringModal] = useState<RecurringInvoice | null | 'NEW'>(null);
  const [showCustomerCsvImport, setShowCustomerCsvImport] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const invoices = data?.invoices ?? [];
  const estimates = data?.estimates ?? [];
  const receipts = data?.receipts ?? [];
  const creditNotes = data?.creditNotes ?? [];
  const recurringInvoices = data?.recurringInvoices ?? [];
  const customers = data?.customers ?? [];

  const q = search.trim().toLowerCase();

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      const matchesStatus = statusFilter === 'ALL' || inv.status === statusFilter;
      const matchesQuery =
        !q ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        (inv.customerName ?? '').toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [invoices, statusFilter, q]);

  const filteredEstimates = useMemo(() => {
    return estimates.filter((est) => {
      const matchesStatus = statusFilter === 'ALL' || est.status === statusFilter;
      const matchesQuery =
        !q ||
        est.estimateNumber.toLowerCase().includes(q) ||
        (est.customerName ?? '').toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [estimates, statusFilter, q]);

  const filteredReceipts = useMemo(() => {
    return receipts.filter(
      (r) =>
        !q ||
        r.receiptNumber.toLowerCase().includes(q) ||
        (r.invoiceNumber ?? '').toLowerCase().includes(q) ||
        (r.customerName ?? '').toLowerCase().includes(q)
    );
  }, [receipts, q]);

  const filteredCreditNotes = useMemo(() => {
    return creditNotes.filter(
      (cn) =>
        !q ||
        cn.creditNoteNumber.toLowerCase().includes(q) ||
        (cn.invoiceNumber ?? '').toLowerCase().includes(q) ||
        (cn.customerName ?? '').toLowerCase().includes(q) ||
        cn.reason.toLowerCase().includes(q)
    );
  }, [creditNotes, q]);

  const filteredCustomers = useMemo(() => {
    return customers.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [customers, q]);

  const filteredRecurring = useMemo(() => {
    return recurringInvoices.filter(
      (r) =>
        !q ||
        r.title.toLowerCase().includes(q) ||
        (r.customerName ?? '').toLowerCase().includes(q) ||
        r.frequency.toLowerCase().includes(q)
    );
  }, [recurringInvoices, q]);

  const today = todayIso();
  const dueRecurringCount = useMemo(
    () => recurringInvoices.filter((r) => r.active && r.nextRunDate <= today).length,
    [recurringInvoices, today]
  );

  if (!data) return null;

  const handlePostDraft = async (inv: Invoice) => {
    try {
      await mutate((db) => postDraftInvoice(db, inv.id));
      setFeedback(`Invoice #${inv.invoiceNumber} posted to General Ledger.`);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Failed to post invoice');
    }
  };

  const handleVoid = async (inv: Invoice) => {
    try {
      await mutate((db) => voidInvoice(db, inv.id));
      setFeedback(`Invoice #${inv.invoiceNumber} voided with reversing ledger entry.`);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Failed to void invoice');
    }
  };

  const handleConvertEstimate = async (est: Estimate) => {
    try {
      await mutate((db) => convertEstimateToInvoice(db, est.id));
      setSubTab('invoices');
      setStatusFilter('ALL');
      setFeedback(`Estimate #${est.estimateNumber} converted to a posted Invoice.`);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Failed to convert estimate');
    }
  };

  const openCustomerEditor = (cust: Customer | 'NEW') => {
    if (cust === 'NEW') {
      setCustForm({ name: '', email: '', phone: '', address: '', notes: '' });
    } else {
      setCustForm({
        name: cust.name,
        email: cust.email,
        phone: cust.phone,
        address: cust.address,
        notes: cust.notes,
      });
    }
    setCustomerModal(cust);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custForm.name.trim()) return;
    await mutate((db) =>
      saveCustomer(db, {
        id: customerModal && customerModal !== 'NEW' ? customerModal.id : undefined,
        ...custForm,
      })
    );
    setCustomerModal(null);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-900">
            Sales &amp; Receivables
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Estimates, Invoices, Payment Receipts, and Customer Statements
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onNewEstimate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Estimate
          </button>
          <button
            type="button"
            onClick={onNewInvoice}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Invoice
          </button>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 bg-[#EEF5E7] border border-[#436B1E]/30 rounded-lg text-xs text-[#355616] flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Segmented Tabs & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {(
            [
              ['invoices', `Invoices (${invoices.length})`],
              ['estimates', `Estimates (${estimates.length})`],
              ['receipts', `Receipts (${receipts.length})`],
              ['credit_notes', `Credit Notes (${creditNotes.length})`],
              ['recurring', `Recurring (${recurringInvoices.length})`],
              ['customers', `Customers (${customers.length})`],
            ] as Array<[SalesSubTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setSubTab(key);
                setStatusFilter('ALL');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          {(subTab === 'invoices' || subTab === 'estimates') && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
            >
              <option value="ALL">All Statuses</option>
              {subTab === 'invoices' ? (
                <>
                  <option value="DRAFT">Draft</option>
                  <option value="SENT">Sent</option>
                  <option value="PARTIAL">Partial</option>
                  <option value="PAID">Paid</option>
                  <option value="OVERDUE">Overdue</option>
                  <option value="VOID">Void</option>
                </>
              ) : (
                <>
                  <option value="DRAFT">Draft</option>
                  <option value="SENT">Sent</option>
                  <option value="CONVERTED">Converted</option>
                </>
              )}
            </select>
          )}

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search number or customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white w-56"
            />
          </div>

          {subTab === 'customers' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCustomerCsvImport(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Import CSV
              </button>
              <button
                type="button"
                onClick={() => openCustomerEditor('NEW')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#436B1E] bg-[#EEF5E7] rounded-md whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Add Customer
              </button>
            </div>
          )}

          {subTab === 'recurring' && (
            <div className="flex items-center gap-2">
              {dueRecurringCount > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await mutate((db) => runDueRecurringInvoices(db, todayIso()));
                    setFeedback(
                      `Generated ${res.generatedIds.length} due recurring invoice(s)${
                        res.draftedDueToStock > 0
                          ? ` (${res.draftedDueToStock} saved as Draft due to low stock)`
                          : ''
                      }.`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-md whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Run {dueRecurringCount} Due Now
                </button>
              )}
              <button
                type="button"
                onClick={() => setRecurringModal('NEW')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#436B1E] bg-[#EEF5E7] rounded-md whitespace-nowrap shrink-0"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                New Contract Schedule
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Invoices Table */}
      {subTab === 'invoices' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4 text-left font-medium">Number</th>
                  <th className="py-2.5 px-4 text-left font-medium">Customer</th>
                  <th className="py-2.5 px-4 text-left font-medium">Dates</th>
                  <th className="py-2.5 px-4 text-left font-medium">Status</th>
                  <th className="py-2.5 px-4 text-right font-medium">Total (USD / ZiG)</th>
                  <th className="py-2.5 px-4 text-right font-medium">Due (USD)</th>
                  <th className="py-2.5 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((inv) => {
                  const credited = inv.creditedUsdCents ?? 0;
                  const dueUsd = Math.max(0, inv.totalUsdCents - inv.paidUsdCents - credited);
                  return (
                    <tr
                      key={inv.id}
                      className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        #{inv.invoiceNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{inv.customerName}</div>
                        <div className="text-[11px] text-slate-500">{inv.customerEmail}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        <div>Issued {formatShortDate(inv.issueDate)}</div>
                        <div className="text-[11px] text-slate-400">
                          Due {formatShortDate(inv.dueDate)}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-medium">
                        <span
                          className={
                            inv.status === 'PAID'
                              ? 'text-[#16A34A]'
                              : inv.status === 'OVERDUE'
                                ? 'text-red-600'
                                : inv.status === 'PARTIAL'
                                  ? 'text-amber-600'
                                  : inv.status === 'VOID'
                                    ? 'text-slate-400 line-through'
                                    : 'text-slate-700'
                          }
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-medium text-slate-900">
                          {formatUsd(inv.totalUsdCents)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatZig(inv.totalZigCents)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        <div>{inv.status === 'VOID' ? '$0.00' : formatUsd(dueUsd)}</div>
                        {credited > 0 && (
                          <div className="text-[10px] text-[#C62828] font-normal">
                            Credited {formatUsd(credited)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onPreviewDocument({ type: 'INVOICE', doc: inv })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                          >
                            <Eye className="w-3 h-3" />
                            PDF
                          </button>

                          {inv.status === 'DRAFT' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onEditInvoice(inv)}
                                className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePostDraft(inv)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#436B1E] rounded"
                              >
                                <Send className="w-3 h-3" />
                                Post
                              </button>
                            </>
                          )}

                          {(inv.status === 'SENT' ||
                            inv.status === 'PARTIAL' ||
                            inv.status === 'OVERDUE') &&
                            dueUsd > 0 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onRecordPayment(inv)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#436B1E] bg-[#EEF5E7] hover:bg-[#e1eed5] rounded"
                                >
                                  <CreditCard className="w-3 h-3" />
                                  Record Payment
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setCreditInvoice(inv)}
                                  title="Issue Credit Note / Sales Return"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#C62828] bg-red-50 hover:bg-red-100 rounded"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Credit
                                </button>
                              </>
                            )}

                          {inv.status !== 'VOID' &&
                            inv.status !== 'DRAFT' &&
                            inv.paidUsdCents === 0 &&
                            credited === 0 && (
                              <button
                                type="button"
                                onClick={() => handleVoid(inv)}
                                title="Void invoice and post reversal"
                                className="p-1 text-slate-400 hover:text-red-600"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Estimates Table */}
      {subTab === 'estimates' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4 text-left font-medium">Estimate #</th>
                  <th className="py-2.5 px-4 text-left font-medium">Customer</th>
                  <th className="py-2.5 px-4 text-left font-medium">Valid Until</th>
                  <th className="py-2.5 px-4 text-left font-medium">Status</th>
                  <th className="py-2.5 px-4 text-right font-medium">Total (USD / ZiG)</th>
                  <th className="py-2.5 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredEstimates.map((est) => (
                  <tr
                    key={est.id}
                    className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      #{est.estimateNumber}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{est.customerName}</div>
                      <div className="text-[11px] text-slate-500">{est.customerEmail}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {formatShortDate(est.validUntil)}
                    </td>
                    <td className="py-3 px-4 font-medium">
                      <span
                        className={
                          est.status === 'CONVERTED' ? 'text-[#16A34A]' : 'text-slate-700'
                        }
                      >
                        {est.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <div className="font-medium text-slate-900">
                        {formatUsd(est.totalUsdCents)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatZig(est.totalZigCents)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onPreviewDocument({ type: 'ESTIMATE', doc: est })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                        >
                          <Eye className="w-3 h-3" />
                          PDF
                        </button>
                        {est.status !== 'CONVERTED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditEstimate(est)}
                              className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConvertEstimate(est)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              Convert to Invoice
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Receipts Table */}
      {subTab === 'receipts' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredReceipts.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No payment receipts recorded yet. Record a payment on any posted invoice to issue a receipt automatically.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-4 text-left font-medium">Receipt #</th>
                    <th className="py-2.5 px-4 text-left font-medium">Customer</th>
                    <th className="py-2.5 px-4 text-left font-medium">Invoice</th>
                    <th className="py-2.5 px-4 text-left font-medium">Method &amp; Date</th>
                    <th className="py-2.5 px-4 text-right font-medium">Paid (USD / ZiG)</th>
                    <th className="py-2.5 px-4 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredReceipts.map((r: Receipt) => (
                    <tr
                      key={r.id}
                      className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        #{r.receiptNumber}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {r.customerName}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">
                        #{r.invoiceNumber}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {r.paymentMethod === 'USD_CASH'
                          ? 'USD Cash'
                          : 'TN Cybertech Bank (ZiG)'}{' '}
                        · {formatShortDate(r.paymentDate)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-medium text-[#16A34A]">
                          {formatUsd(r.amountPaidUsdCents)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatZig(r.amountPaidZigCents)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onPreviewDocument({ type: 'RECEIPT', doc: r })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                        >
                          <Eye className="w-3 h-3" />
                          View Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Credit Notes Table */}
      {subTab === 'credit_notes' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredCreditNotes.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No credit notes issued yet. Click <span className="font-semibold">Credit</span> on any open posted invoice to record a sales return or allowance.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-4 text-left font-medium">Credit Note #</th>
                    <th className="py-2.5 px-4 text-left font-medium">Customer</th>
                    <th className="py-2.5 px-4 text-left font-medium">Invoice</th>
                    <th className="py-2.5 px-4 text-left font-medium">Date &amp; Reason</th>
                    <th className="py-2.5 px-4 text-right font-medium">Credited (USD / ZiG)</th>
                    <th className="py-2.5 px-4 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCreditNotes.map((cn: CreditNote) => (
                    <tr
                      key={cn.id}
                      className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-[#C62828]">
                        #{cn.creditNoteNumber}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{cn.customerName}</td>
                      <td className="py-3 px-4 font-mono text-slate-700">#{cn.invoiceNumber}</td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>
                          {formatShortDate(cn.issueDate)} ·{' '}
                          {cn.restockItems ? 'Restocked' : 'Allowance'}
                        </div>
                        {cn.reason && (
                          <div className="text-[11px] text-slate-400 truncate max-w-xs">
                            {cn.reason}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-medium text-[#C62828]">
                          {formatUsd(cn.totalUsdCents)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatZig(cn.totalZigCents)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onPreviewDocument({ type: 'CREDIT_NOTE', doc: cn })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                        >
                          <Eye className="w-3 h-3" />
                          View PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Recurring Invoices & Maintenance Contracts */}
      {subTab === 'recurring' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredRecurring.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-xs text-slate-600 font-medium">
                No recurring billing schedules configured yet.
              </p>
              <p className="text-xs text-slate-400">
                Create a monthly or quarterly maintenance contract to generate USD/ZiG invoices on schedule.
              </p>
              <button
                type="button"
                onClick={() => setRecurringModal('NEW')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md mt-2"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                Create Recurring Schedule
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 px-4 text-left font-medium">Contract / Schedule</th>
                    <th className="py-2.5 px-4 text-left font-medium">Customer</th>
                    <th className="py-2.5 px-4 text-left font-medium">Frequency &amp; Next Run</th>
                    <th className="py-2.5 px-4 text-left font-medium">Status</th>
                    <th className="py-2.5 px-4 text-right font-medium">Cycle Amount (USD / ZiG)</th>
                    <th className="py-2.5 px-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecurring.map((rec) => {
                    const isDue = rec.active && rec.nextRunDate <= today;
                    return (
                      <tr
                        key={rec.id}
                        className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                      >
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{rec.title}</div>
                          <div className="text-[11px] text-slate-400">
                            {rec.lines.length} line{rec.lines.length === 1 ? '' : 's'} ·{' '}
                            {rec.autoPost ? 'Auto-Post GL' : 'Save Draft'}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800">
                          {rec.customerName}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          <div className="font-medium text-slate-800">{rec.frequency}</div>
                          <div
                            className={`text-[11px] ${
                              isDue ? 'text-amber-700 font-semibold' : 'text-slate-400'
                            }`}
                          >
                            Next: {formatShortDate(rec.nextRunDate)}
                            {isDue ? ' (Due)' : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-medium">
                          <span
                            className={rec.active ? 'text-[#16A34A]' : 'text-slate-400'}
                          >
                            {rec.active ? 'ACTIVE' : 'PAUSED'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <div className="font-medium text-slate-900">
                            {formatUsd(rec.totalUsdCents)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatZig(rec.totalZigCents)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await mutate((db) =>
                                  generateInvoiceFromRecurring(db, rec.id, todayIso())
                                );
                                setSubTab('invoices');
                                setFeedback(
                                  res.draftedDueToStock
                                    ? `Invoice generated as Draft from "${rec.title}" (insufficient stock for auto-post).`
                                    : `Invoice generated from "${rec.title}" and next billing date advanced.`
                                );
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#436B1E] bg-[#EEF5E7] hover:bg-[#e1eed5] rounded"
                            >
                              <Send className="w-3 h-3" />
                              Generate Now
                            </button>
                            <button
                              type="button"
                              onClick={() => setRecurringModal(rec)}
                              className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              title={rec.active ? 'Pause schedule' : 'Resume schedule'}
                              onClick={() =>
                                mutate((db) => toggleRecurringInvoiceActive(db, rec.id))
                              }
                              className="p-1 text-slate-400 hover:text-slate-700"
                            >
                              {rec.active ? (
                                <PauseCircle className="w-3.5 h-3.5" />
                              ) : (
                                <PlayCircle className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              title="Delete schedule"
                              onClick={() =>
                                mutate((db) => deleteRecurringInvoice(db, rec.id))
                              }
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Customers Table */}
      {subTab === 'customers' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4 text-left font-medium">Customer</th>
                  <th className="py-2.5 px-4 text-left font-medium">Contact</th>
                  <th className="py-2.5 px-4 text-right font-medium">Total Billed (USD)</th>
                  <th className="py-2.5 px-4 text-right font-medium">Outstanding (USD)</th>
                  <th className="py-2.5 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{c.name}</div>
                      {c.address && (
                        <div className="text-[11px] text-slate-500">{c.address}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <div>{c.email || '—'}</div>
                      {c.phone && <div className="text-[11px] text-slate-400">{c.phone}</div>}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {formatUsd(c.billedUsdCents ?? 0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatUsd(c.outstandingUsdCents ?? 0)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setStatementCustomerId(c.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#436B1E] bg-[#EEF5E7] hover:bg-[#e1eed5] rounded"
                        >
                          <FileSpreadsheet className="w-3 h-3" />
                          Statement
                        </button>
                        <button
                          type="button"
                          onClick={() => openCustomerEditor(c)}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline px-1.5 py-1"
                        >
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Customer Modal */}
      {customerModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 shadow-xl">
            <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">
              {customerModal === 'NEW' ? 'Add Customer' : 'Edit Customer'}
            </h3>
            <form onSubmit={handleSaveCustomer} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Name</label>
                <input
                  required
                  value={custForm.name}
                  onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={custForm.email}
                  onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Phone</label>
                <input
                  value={custForm.phone}
                  onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Address</label>
                <input
                  value={custForm.address}
                  onChange={(e) => setCustForm({ ...custForm, address: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCustomerModal(null)}
                  className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#436B1E] text-white font-medium rounded-md"
                >
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <CustomerStatementModal
        customerId={statementCustomerId}
        onClose={() => setStatementCustomerId(null)}
      />

      {creditInvoice && (
        <CreditNoteModal
          invoice={creditInvoice}
          onClose={() => setCreditInvoice(null)}
          onCreated={(cnId) => {
            setCreditInvoice(null);
            setSubTab('credit_notes');
            setFeedback('Credit Note issued and posted to the General Ledger.');
            const created = data.creditNotes.find((c) => c.id === cnId);
            if (created) {
              onPreviewDocument({ type: 'CREDIT_NOTE', doc: created });
            }
          }}
        />
      )}

      {recurringModal && (
        <RecurringInvoiceModal
          editing={recurringModal === 'NEW' ? null : recurringModal}
          onClose={() => setRecurringModal(null)}
          onSaved={() => {
            setRecurringModal(null);
            setSubTab('recurring');
            setFeedback('Recurring billing schedule saved.');
          }}
        />
      )}
      <CsvBulkImportModal
        open={showCustomerCsvImport}
        mode="CUSTOMERS"
        onClose={() => setShowCustomerCsvImport(false)}
        onImported={(summary) => {
          setShowCustomerCsvImport(false);
          setFeedback(summary);
        }}
      />
    </div>
  );
}
