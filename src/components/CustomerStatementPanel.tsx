import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CreditCard,
  Download,
  Eye,
  FileSpreadsheet,
  Mail,
  MessageSquare,
  Users,
} from 'lucide-react';
import { getCustomerStatement } from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import type { Invoice } from '../types/accounting.ts';
import { formatShortDate, formatUsd, formatZig, todayIso } from '../utils/currency.ts';
import {
  buildCustomerStatementPdfFile,
  downloadCustomerStatementPdf,
} from '../utils/statementPdf.ts';
import { formatStatementSharePayload, sharePdfForWhatsApp } from '../utils/shareFormat.ts';

interface CustomerStatementPanelProps {
  initialCustomerId?: string | null;
  onPreviewInvoice?: (invoice: Invoice) => void;
  onRecordPayment?: (invoice: Invoice) => void;
}

export function CustomerStatementPanel({
  initialCustomerId,
  onPreviewInvoice,
  onRecordPayment,
}: CustomerStatementPanelProps) {
  const { db, data } = useBooks();
  const today = todayIso();

  const [onlyOpenBalances, setOnlyOpenBalances] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(initialCustomerId ?? '');
  const [startDate, setStartDate] = useState('2020-01-01');
  const [endDate, setEndDate] = useState(today);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialCustomerId) {
      setSelectedCustomerId(initialCustomerId);
    }
  }, [initialCustomerId]);

  const customers = data?.customers ?? [];
  const filteredCustomers = useMemo(() => {
    const list = onlyOpenBalances
      ? customers.filter((c) => (c.outstandingUsdCents ?? 0) > 0)
      : customers;
    return list;
  }, [customers, onlyOpenBalances]);

  useEffect(() => {
    if (!customers.length) return;
    const stillValid = customers.some((c) => c.id === selectedCustomerId);
    if (!stillValid) {
      const firstWithDue = customers.find((c) => (c.outstandingUsdCents ?? 0) > 0);
      setSelectedCustomerId((firstWithDue ?? customers[0]).id);
    }
  }, [customers, selectedCustomerId]);

  const statement = useMemo(() => {
    if (!db || !selectedCustomerId) return null;
    try {
      return getCustomerStatement(db, selectedCustomerId, startDate, endDate);
    } catch {
      return null;
    }
  }, [db, selectedCustomerId, startDate, endDate, data]);

  if (!db || !data) return null;

  const customersWithBalanceCount = customers.filter(
    (c) => (c.outstandingUsdCents ?? 0) > 0
  ).length;

  const applyPreset = (preset: 'month' | 'quarter' | 'year' | 'all') => {
    const now = todayIso();
    setEndDate(now);
    if (preset === 'month') {
      setStartDate(`${now.slice(0, 7)}-01`);
    } else if (preset === 'quarter') {
      const dt = new Date(`${now}T00:00:00Z`);
      dt.setUTCDate(dt.getUTCDate() - 90);
      setStartDate(dt.toISOString().slice(0, 10));
    } else if (preset === 'year') {
      setStartDate(`${now.slice(0, 4)}-01-01`);
    } else {
      setStartDate('2020-01-01');
    }
  };

  const handleDownloadPdf = () => {
    if (!statement) return;
    const filename = downloadCustomerStatementPdf(statement, data.settings);
    setNotice(`Saved ${filename} to your downloads.`);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const sharePayload = statement
    ? formatStatementSharePayload(statement, data.settings)
    : null;

  const handleShareWhatsAppPdf = async () => {
    if (!statement || !sharePayload) return;
    const { file, filename, blob } = buildCustomerStatementPdfFile(statement, data.settings);
    const outcome = await sharePdfForWhatsApp({
      file,
      filename,
      blob,
      title: sharePayload.subject,
      text: sharePayload.whatsappText,
    });
    if (outcome.mode === 'NATIVE_SHARE') {
      setNotice(`Shared ${outcome.filename} via your device share sheet.`);
    } else if (outcome.mode === 'DOWNLOAD_AND_COPY') {
      setNotice(
        outcome.copiedText
          ? `Downloaded ${outcome.filename} and copied WhatsApp caption — attach the PDF file in WhatsApp and paste.`
          : `Downloaded ${outcome.filename} — attach the PDF file directly in WhatsApp.`
      );
    }
    if (outcome.mode !== 'CANCELLED') {
      window.setTimeout(() => setNotice(null), 5000);
    }
  };

  const handleExportCsv = () => {
    if (!statement) return;
    const unpaidHeader = 'Section,Invoice #,Issue Date,Due Date,Status,Total USD,Paid/Credited USD,Balance Due USD,Balance Due ZIG\n';
    const unpaidCsv = statement.unpaidInvoices
      .map(
        (u) =>
          `UNPAID_INVOICE,#${u.invoiceNumber},${u.issueDate},${u.dueDate},${u.daysOverdue > 0 ? `${u.daysOverdue}d overdue` : u.status},${(u.totalUsdCents / 100).toFixed(2)},${((u.paidUsdCents + u.creditedUsdCents) / 100).toFixed(2)},${(u.balanceDueUsdCents / 100).toFixed(2)},${(u.balanceDueZigCents / 100).toFixed(2)}`
      )
      .join('\n');
    const ledgerHeader =
      '\nDate,Type,Reference,Description,Debit USD,Credit USD,Running Balance USD,Running Balance ZIG\n';
    const openingRow = `${statement.startDate},OPENING,,"Opening Balance Brought Forward",,,${(statement.openingBalanceUsdCents / 100).toFixed(2)},${(statement.openingBalanceZigCents / 100).toFixed(2)}\n`;
    const ledgerRows = statement.lines
      .map(
        (l) =>
          `${l.date},${l.type},"${l.reference}","${l.description.replace(/"/g, '""')}",${(l.debitUsdCents / 100).toFixed(2)},${(l.creditUsdCents / 100).toFixed(2)},${(l.runningBalanceUsdCents / 100).toFixed(2)},${(l.runningBalanceZigCents / 100).toFixed(2)}`
      )
      .join('\n');
    const csv = `${unpaidHeader}${unpaidCsv}\n${ledgerHeader}${openingRow}${ledgerRows}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olcommz-statement-${statement.customer.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${endDate}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (customers.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
        No customers found in this workspace yet. Add or import customers to generate statements.
      </div>
    );
  }

  const pastDueUsdCents = statement
    ? statement.unpaidInvoices
        .filter((u) => u.daysOverdue > 0)
        .reduce((s, u) => s + u.balanceDueUsdCents, 0)
    : 0;
  const pastDueCount = statement
    ? statement.unpaidInvoices.filter((u) => u.daysOverdue > 0).length
    : 0;
  const unpaidOriginalUsd = statement
    ? statement.unpaidInvoices.reduce((s, u) => s + u.totalUsdCents, 0)
    : 0;
  const unpaidSettledUsd = statement
    ? statement.unpaidInvoices.reduce((s, u) => s + u.paidUsdCents + u.creditedUsdCents, 0)
    : 0;

  return (
    <div className="space-y-5">
      {/* Customer Picker & Action Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#436B1E]" />
              <label
                htmlFor="statement-customer-select"
                className="text-xs font-semibold text-slate-800 whitespace-nowrap"
              >
                Customer
              </label>
            </div>
            <select
              id="statement-customer-select"
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="flex-1 min-w-[240px] max-w-md px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-900"
            >
              {(filteredCustomers.length > 0 ? filteredCustomers : customers).map((c) => {
                const due = c.outstandingUsdCents ?? 0;
                return (
                  <option key={c.id} value={c.id}>
                    {c.name} — {due > 0 ? `${formatUsd(due)} due` : 'Settled ($0.00)'}
                  </option>
                );
              })}
            </select>

            <button
              type="button"
              onClick={() => setOnlyOpenBalances((prev) => !prev)}
              className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                onlyOpenBalances
                  ? 'bg-[#EEF5E7] border-[#436B1E]/40 text-[#355616]'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {onlyOpenBalances
                ? `Showing Open Balances (${customersWithBalanceCount})`
                : `Filter Open Balances (${customersWithBalanceCount})`}
            </button>
          </div>

          {statement && sharePayload && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleShareWhatsAppPdf}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md"
              >
                {notice ? <Check className="w-3.5 h-3.5" /> : <MessageSquare className="w-3.5 h-3.5" />}
                WhatsApp PDF
              </button>
              <a
                href={sharePayload.mailtoHref}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
              >
                <Mail className="w-3.5 h-3.5" />
                Email
              </a>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
            </div>
          )}
        </div>

        {/* Date Range Bar */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'All Time'],
                ['year', 'This Year'],
                ['quarter', 'Last 90 Days'],
                ['month', 'This Month'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className="px-2.5 py-1 text-[11px] font-medium bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 rounded"
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-500">Statement Period:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1 border border-slate-200 rounded bg-white text-xs"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1 border border-slate-200 rounded bg-white text-xs"
            />
          </div>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 bg-[#EEF5E7] border border-[#436B1E]/30 rounded-lg text-xs text-[#355616] flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[11px] font-medium hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {statement && (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#EEF5E7] border border-[#436B1E]/30 rounded-lg p-4">
              <p className="text-xs font-medium text-[#355616]">Total Balance Due</p>
              <p className="mt-1 font-mono text-xl font-bold text-[#355616] tabular-nums">
                {formatUsd(statement.totalUnpaidUsdCents)}
              </p>
              <p className="text-[11px] font-mono text-[#436B1E] tabular-nums">
                {formatZig(statement.totalUnpaidZigCents)} · {statement.unpaidInvoices.length} unpaid invoice
                {statement.unpaidInvoices.length === 1 ? '' : 's'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Overdue Balance</p>
              <p
                className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                  pastDueUsdCents > 0 ? 'text-[#C62828]' : 'text-slate-900'
                }`}
              >
                {formatUsd(pastDueUsdCents)}
              </p>
              <p className="text-[11px] text-slate-500">
                {pastDueCount > 0
                  ? `${pastDueCount} invoice${pastDueCount === 1 ? '' : 's'} past due`
                  : 'All open invoices current'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Billed in Period</p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {formatUsd(statement.totalInvoicedUsdCents)}
              </p>
              <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                {formatZig(statement.totalInvoicedZigCents)}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Payments &amp; Credits</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#16A34A] tabular-nums">
                {formatUsd(statement.totalCreditedUsdCents)}
              </p>
              <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                {formatZig(statement.totalCreditedZigCents)}
              </p>
            </div>
          </div>

          {/* Aggregated Unpaid Invoices Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Aggregated Unpaid Invoices — {statement.customer.name}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {statement.customer.email || 'No email'}
                  {statement.customer.phone ? ` · ${statement.customer.phone}` : ''}
                  {statement.customer.address ? ` · ${statement.customer.address}` : ''}
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-[#355616] bg-[#EEF5E7] px-2.5 py-1 rounded">
                {statement.unpaidInvoices.length} Open · {formatUsd(statement.totalUnpaidUsdCents)} Due
              </span>
            </div>

            {statement.unpaidInvoices.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No unpaid invoices for {statement.customer.name} as of {statement.endDate}. Account balance is settled.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                      <th className="py-2.5 px-4 text-left font-medium">Invoice #</th>
                      <th className="py-2.5 px-4 text-left font-medium">Issue Date</th>
                      <th className="py-2.5 px-4 text-left font-medium">Due Date</th>
                      <th className="py-2.5 px-4 text-left font-medium">Aging</th>
                      <th className="py-2.5 px-4 text-right font-medium">Invoice Total</th>
                      <th className="py-2.5 px-4 text-right font-medium">Paid / Credited</th>
                      <th className="py-2.5 px-4 text-right font-medium">Balance Due (USD / ZiG)</th>
                      {(onPreviewInvoice || onRecordPayment) && (
                        <th className="py-2.5 px-4 text-right font-medium">Actions</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {statement.unpaidInvoices.map((u) => {
                      const matchedInv = data.invoices.find((i) => i.id === u.invoiceId);
                      return (
                        <tr
                          key={u.invoiceId}
                          className="border-b border-slate-100 hover:bg-slate-50/70"
                        >
                          <td className="py-2.5 px-4 font-mono font-semibold text-[#C62828] whitespace-nowrap">
                            #{u.invoiceNumber}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                            {formatShortDate(u.issueDate)}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                            {formatShortDate(u.dueDate)}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            {u.daysOverdue > 0 ? (
                              <span className="inline-flex items-center gap-1 text-[#C62828] font-medium">
                                <AlertCircle className="w-3 h-3" />
                                {u.daysOverdue}d overdue
                              </span>
                            ) : (
                              <span className="text-slate-600">
                                {u.status === 'PARTIAL' ? 'Partial · Current' : 'Current'}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                            {formatUsd(u.totalUsdCents)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#16A34A]">
                            {u.paidUsdCents + u.creditedUsdCents > 0
                              ? formatUsd(u.paidUsdCents + u.creditedUsdCents)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            <div className="font-semibold text-slate-900">
                              {formatUsd(u.balanceDueUsdCents)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {formatZig(u.balanceDueZigCents)}
                            </div>
                          </td>
                          {(onPreviewInvoice || onRecordPayment) && (
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {onPreviewInvoice && matchedInv && (
                                  <button
                                    type="button"
                                    onClick={() => onPreviewInvoice(matchedInv)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                                  >
                                    <Eye className="w-3 h-3" />
                                    PDF
                                  </button>
                                )}
                                {onRecordPayment && matchedInv && (
                                  <button
                                    type="button"
                                    onClick={() => onRecordPayment(matchedInv)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#436B1E] bg-[#EEF5E7] hover:bg-[#e1eed5] rounded"
                                  >
                                    <CreditCard className="w-3 h-3" />
                                    Pay
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                    <tr className="bg-[#EEF5E7] font-bold text-slate-900">
                      <td colSpan={4} className="py-3 px-4">
                        Total Unpaid Invoices ({statement.unpaidInvoices.length})
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatUsd(unpaidOriginalUsd)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#16A34A]">
                        {formatUsd(unpaidSettledUsd)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#355616]">
                        <div>{formatUsd(statement.totalUnpaidUsdCents)}</div>
                        <div className="text-[11px] font-medium text-[#436B1E]">
                          {formatZig(statement.totalUnpaidZigCents)}
                        </div>
                      </td>
                      {(onPreviewInvoice || onRecordPayment) && <td />}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Chronological Statement Ledger */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Statement Ledger Activity ({statement.startDate} to {statement.endDate})
              </h2>
              <span className="text-xs text-slate-500">
                Closing Balance: <span className="font-mono font-semibold text-slate-900">{formatUsd(statement.closingBalanceUsdCents)}</span>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="py-2.5 px-4 text-left font-medium">Date</th>
                    <th className="py-2.5 px-4 text-left font-medium">Reference</th>
                    <th className="py-2.5 px-4 text-left font-medium">Description</th>
                    <th className="py-2.5 px-4 text-right font-medium">Debit (USD)</th>
                    <th className="py-2.5 px-4 text-right font-medium">Credit (USD)</th>
                    <th className="py-2.5 px-4 text-right font-medium">Balance (USD)</th>
                    <th className="py-2.5 px-4 text-right font-medium">Balance (ZiG)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-slate-100 bg-slate-50/50 text-slate-600">
                    <td className="py-2.5 px-4 font-mono">{formatShortDate(statement.startDate)}</td>
                    <td className="py-2.5 px-4 font-medium">OPENING</td>
                    <td className="py-2.5 px-4">Opening Balance Brought Forward</td>
                    <td className="py-2.5 px-4 text-right font-mono">—</td>
                    <td className="py-2.5 px-4 text-right font-mono">—</td>
                    <td className="py-2.5 px-4 text-right font-mono font-medium text-slate-900 tabular-nums">
                      {formatUsd(statement.openingBalanceUsdCents)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-600 tabular-nums">
                      {formatZig(statement.openingBalanceZigCents)}
                    </td>
                  </tr>

                  {statement.lines.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        No account activity in this date range.
                      </td>
                    </tr>
                  ) : (
                    statement.lines.map((line) => (
                      <tr
                        key={line.id}
                        className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                      >
                        <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                          {formatShortDate(line.date)}
                        </td>
                        <td className="py-2.5 px-4 font-mono font-semibold text-[#C62828] whitespace-nowrap">
                          {line.reference}
                        </td>
                        <td className="py-2.5 px-4 text-slate-800">{line.description}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                          {line.debitUsdCents > 0 ? formatUsd(line.debitUsdCents) : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#16A34A]">
                          {line.creditUsdCents > 0 ? formatUsd(line.creditUsdCents) : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {formatUsd(line.runningBalanceUsdCents)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                          {formatZig(line.runningBalanceZigCents)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
