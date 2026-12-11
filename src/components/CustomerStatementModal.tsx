import React, { useMemo, useState } from 'react';
import { Check, Download, FileSpreadsheet, Mail, MessageSquare, X } from 'lucide-react';
import { getCustomerStatement } from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import { formatShortDate, formatUsd, formatZig, todayIso } from '../utils/currency.ts';
import { buildCustomerStatementPdfFile, downloadCustomerStatementPdf } from '../utils/statementPdf.ts';
import { formatStatementSharePayload, sharePdfForWhatsApp } from '../utils/shareFormat.ts';

interface CustomerStatementModalProps {
  customerId: string | null;
  onClose: () => void;
}

export function CustomerStatementModal({ customerId, onClose }: CustomerStatementModalProps) {
  const { db, data } = useBooks();
  const today = todayIso();
  const [startDate, setStartDate] = useState(`${today.slice(0, 4)}-01-01`);
  const [endDate, setEndDate] = useState(today);
  const [downloadedName, setDownloadedName] = useState<string | null>(null);
  const [whatsappNotice, setWhatsappNotice] = useState<string | null>(null);

  const statement = useMemo(() => {
    if (!db || !customerId) return null;
    try {
      return getCustomerStatement(db, customerId, startDate, endDate);
    } catch {
      return null;
    }
  }, [db, customerId, startDate, endDate]);

  if (!customerId || !statement || !data) return null;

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
    const file = downloadCustomerStatementPdf(statement, data.settings);
    setDownloadedName(file);
  };

  const sharePayload = formatStatementSharePayload(statement, data.settings);

  const handleShareWhatsAppPdf = async () => {
    const { file, filename, blob } = buildCustomerStatementPdfFile(statement, data.settings);
    const outcome = await sharePdfForWhatsApp({
      file,
      filename,
      blob,
      title: sharePayload.subject,
      text: sharePayload.whatsappText,
    });
    if (outcome.mode === 'NATIVE_SHARE') {
      setWhatsappNotice(`Shared ${outcome.filename} via your device share sheet.`);
    } else if (outcome.mode === 'DOWNLOAD_AND_COPY') {
      setWhatsappNotice(
        outcome.copiedText
          ? `Downloaded ${outcome.filename} and copied WhatsApp caption — attach the PDF file in WhatsApp and paste.`
          : `Downloaded ${outcome.filename} — attach the PDF file directly in WhatsApp.`
      );
    }
    if (outcome.mode !== 'CANCELLED') {
      window.setTimeout(() => setWhatsappNotice(null), 5000);
    }
  };

  const handleExportCsv = () => {
    const header =
      'Date,Type,Reference,Description,Debit USD,Credit USD,Running Balance USD,Running Balance ZIG\n';
    const openingRow = `${statement.startDate},OPENING,,"Opening Balance Brought Forward",,,${(statement.openingBalanceUsdCents / 100).toFixed(2)},${(statement.openingBalanceZigCents / 100).toFixed(2)}\n`;
    const rows = statement.lines
      .map(
        (l) =>
          `${l.date},${l.type},"${l.reference}","${l.description.replace(/"/g, '""')}",${(l.debitUsdCents / 100).toFixed(2)},${(l.creditUsdCents / 100).toFixed(2)},${(l.runningBalanceUsdCents / 100).toFixed(2)},${(l.runningBalanceZigCents / 100).toFixed(2)}`
      )
      .join('\n');
    const csv = header + openingRow + rows;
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

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Statement of Account — {statement.customer.name}
            </h2>
            <p className="text-[11px] text-slate-500">
              {statement.customer.email || 'No email on file'} · {statement.startDate} to{' '}
              {statement.endDate}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleShareWhatsAppPdf}
              title="Share Statement PDF to WhatsApp (or download PDF + copy caption)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md"
            >
              {whatsappNotice ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <MessageSquare className="w-3.5 h-3.5" />
              )}
              {whatsappNotice ? 'PDF Ready' : 'WhatsApp PDF'}
            </button>
            <a
              href={sharePayload.mailtoHref}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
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
            <button
              type="button"
              onClick={onClose}
              aria-label="Close statement"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Date Filter Bar */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            {(
              [
                ['month', 'This Month'],
                ['quarter', 'Last 90 Days'],
                ['year', 'This Year'],
                ['all', 'All Time'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className="px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 rounded"
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <label className="text-slate-500">From</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1 border border-slate-200 rounded bg-white text-xs"
            />
            <label className="text-slate-500">To</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1 border border-slate-200 rounded bg-white text-xs"
            />
          </div>
        </div>

        {(downloadedName || whatsappNotice) && (
          <div className="mx-5 mt-3 px-3.5 py-2 rounded-lg bg-[#EEF5E7] border border-[#436B1E]/30 text-xs text-[#355616] flex items-center justify-between">
            <span>
              {whatsappNotice ? (
                whatsappNotice
              ) : (
                <>
                  Saved <span className="font-mono font-medium">{downloadedName}</span> to your downloads.
                </>
              )}
            </span>
            <button
              type="button"
              onClick={() => {
                setDownloadedName(null);
                setWhatsappNotice(null);
              }}
              className="text-[11px] font-medium hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p className="text-[11px] text-slate-500">Opening Balance</p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatUsd(statement.openingBalanceUsdCents)}
              </p>
              <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                {formatZig(statement.openingBalanceZigCents)}
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p className="text-[11px] text-slate-500">Billed in Period</p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatUsd(statement.totalInvoicedUsdCents)}
              </p>
              <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                {formatZig(statement.totalInvoicedZigCents)}
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p className="text-[11px] text-slate-500">Payments &amp; Credits</p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#16A34A] tabular-nums">
                {formatUsd(statement.totalCreditedUsdCents)}
              </p>
              <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                {formatZig(statement.totalCreditedZigCents)}
              </p>
            </div>
            <div className="bg-[#EEF5E7] border border-[#436B1E]/30 rounded-lg p-3">
              <p className="text-[11px] text-[#355616] font-medium">Total Balance Due</p>
              <p className="mt-1 font-mono text-sm font-bold text-[#355616] tabular-nums">
                {formatUsd(statement.totalUnpaidUsdCents)}
              </p>
              <p className="text-[11px] font-mono text-[#436B1E] tabular-nums">
                {formatZig(statement.totalUnpaidZigCents)} · {statement.unpaidInvoices.length} unpaid
              </p>
            </div>
          </div>

          {/* Unpaid Invoices Aggregation */}
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-800">
                Unpaid Invoices ({statement.unpaidInvoices.length})
              </h3>
              <span className="text-xs font-mono font-semibold text-[#355616]">
                Total Due: {formatUsd(statement.totalUnpaidUsdCents)}
              </span>
            </div>
            {statement.unpaidInvoices.length === 0 ? (
              <div className="py-4 px-3.5 text-center text-xs text-slate-500">
                No unpaid invoices as of {statement.endDate}.
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                    <th className="py-2 px-3 text-left font-medium">Invoice #</th>
                    <th className="py-2 px-3 text-left font-medium">Due Date</th>
                    <th className="py-2 px-3 text-left font-medium">Status</th>
                    <th className="py-2 px-3 text-right font-medium">Total (USD)</th>
                    <th className="py-2 px-3 text-right font-medium">Paid / Credited</th>
                    <th className="py-2 px-3 text-right font-medium">Balance Due</th>
                  </tr>
                </thead>
                <tbody>
                  {statement.unpaidInvoices.map((u) => (
                    <tr key={u.invoiceId} className="border-b border-slate-100 last:border-none">
                      <td className="py-2 px-3 font-mono font-semibold text-[#C62828]">
                        #{u.invoiceNumber}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{formatShortDate(u.dueDate)}</td>
                      <td className="py-2 px-3">
                        {u.daysOverdue > 0 ? (
                          <span className="text-[#C62828] font-medium">{u.daysOverdue}d overdue</span>
                        ) : (
                          <span className="text-slate-600">
                            {u.status === 'PARTIAL' ? 'Partial' : 'Current'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatUsd(u.totalUsdCents)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#16A34A]">
                        {u.paidUsdCents + u.creditedUsdCents > 0
                          ? formatUsd(u.paidUsdCents + u.creditedUsdCents)
                          : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatUsd(u.balanceDueUsdCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="py-2.5 px-3 text-left font-medium">Date</th>
                  <th className="py-2.5 px-3 text-left font-medium">Reference</th>
                  <th className="py-2.5 px-3 text-left font-medium">Description</th>
                  <th className="py-2.5 px-3 text-right font-medium">Debit (USD)</th>
                  <th className="py-2.5 px-3 text-right font-medium">Credit (USD)</th>
                  <th className="py-2.5 px-3 text-right font-medium">Balance (USD)</th>
                  <th className="py-2.5 px-3 text-right font-medium">Balance (ZiG)</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-100 bg-slate-50/50 text-slate-600">
                  <td className="py-2.5 px-3 font-mono">{formatShortDate(statement.startDate)}</td>
                  <td className="py-2.5 px-3 font-medium">OPENING</td>
                  <td className="py-2.5 px-3">Opening Balance Brought Forward</td>
                  <td className="py-2.5 px-3 text-right font-mono">—</td>
                  <td className="py-2.5 px-3 text-right font-mono">—</td>
                  <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-900 tabular-nums">
                    {formatUsd(statement.openingBalanceUsdCents)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-600 tabular-nums">
                    {formatZig(statement.openingBalanceZigCents)}
                  </td>
                </tr>

                {statement.lines.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No transactions in this date range.
                    </td>
                  </tr>
                ) : (
                  statement.lines.map((line) => (
                    <tr
                      key={line.id}
                      className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                    >
                      <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {formatShortDate(line.date)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#C62828] whitespace-nowrap">
                        {line.reference}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800">{line.description}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                        {line.debitUsdCents > 0 ? formatUsd(line.debitUsdCents) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#16A34A]">
                        {line.creditUsdCents > 0 ? formatUsd(line.creditUsdCents) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatUsd(line.runningBalanceUsdCents)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {formatZig(line.runningBalanceZigCents)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
