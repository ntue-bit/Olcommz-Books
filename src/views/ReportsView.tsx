import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
} from 'lucide-react';
import {
  getAgingReport,
  getBalanceSheet,
  getCashFlowReport,
  getProfitAndLoss,
  getTrialBalance,
} from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import { formatShortDate, formatUsd, formatZig, todayIso } from '../utils/currency.ts';
import { CustomerStatementPanel } from '../components/CustomerStatementPanel.tsx';
import type { Invoice } from '../types/accounting.ts';

export type ReportTab = 'pnl' | 'balance' | 'trial' | 'cashflow' | 'aging' | 'statement';

interface ReportsViewProps {
  initialTab?: ReportTab;
  initialCustomerId?: string | null;
  onPreviewInvoice?: (invoice: Invoice) => void;
  onRecordPayment?: (invoice: Invoice) => void;
}

export function ReportsView({
  initialTab,
  initialCustomerId,
  onPreviewInvoice,
  onRecordPayment,
}: ReportsViewProps) {
  const { db, data } = useBooks();
  const [reportTab, setReportTab] = useState<ReportTab>(initialTab ?? 'pnl');
  const [basis, setBasis] = useState<'ACCRUAL' | 'CASH'>('ACCRUAL');
  const [startDate, setStartDate] = useState('2026-01-01');
  const [endDate, setEndDate] = useState('2026-12-31');
  const [agingAsOfDate, setAgingAsOfDate] = useState(todayIso());
  const [expandedPartyIds, setExpandedPartyIds] = useState<Record<string, boolean>>({});
  const [statementCustomerId, setStatementCustomerId] = useState<string | null>(
    initialCustomerId ?? null
  );

  React.useEffect(() => {
    if (initialTab) {
      setReportTab(initialTab);
    }
  }, [initialTab]);

  React.useEffect(() => {
    if (initialCustomerId) {
      setStatementCustomerId(initialCustomerId);
    }
  }, [initialCustomerId]);

  if (!db || !data) return null;

  const pnl = getProfitAndLoss(db, startDate, endDate, basis);
  const balanceSheet = getBalanceSheet(db, endDate);
  const trialBalance = getTrialBalance(db, endDate);
  const cashFlow = getCashFlowReport(db, startDate, endDate);
  const aging = getAgingReport(db, agingAsOfDate);

  const togglePartyExpand = (key: string) => {
    setExpandedPartyIds((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const tbDebitUsd = trialBalance.reduce((s, r) => s + r.debitUsdCents, 0);
  const tbCreditUsd = trialBalance.reduce((s, r) => s + r.creditUsdCents, 0);
  const tbBalanced = tbDebitUsd === tbCreditUsd;
  const bsBalanced =
    balanceSheet.totalAssetsUsdCents ===
    balanceSheet.totalLiabilitiesUsdCents + balanceSheet.totalEquityUsdCents;

  const handleExportCsv = () => {
    let csv = '';
    if (reportTab === 'pnl') {
      csv = 'Section,Code,Account,USD,ZIG\n';
      pnl.incomeLines.forEach((l) => {
        csv += `Income,${l.code},"${l.name}",${(l.amountUsdCents / 100).toFixed(2)},${(l.amountZigCents / 100).toFixed(2)}\n`;
      });
      pnl.cogsLines.forEach((l) => {
        csv += `COGS,${l.code},"${l.name}",${(l.amountUsdCents / 100).toFixed(2)},${(l.amountZigCents / 100).toFixed(2)}\n`;
      });
      pnl.expenseLines.forEach((l) => {
        csv += `Expense,${l.code},"${l.name}",${(l.amountUsdCents / 100).toFixed(2)},${(l.amountZigCents / 100).toFixed(2)}\n`;
      });
      csv += `Net Profit,,,"${(pnl.netProfitUsdCents / 100).toFixed(2)}","${(pnl.netProfitZigCents / 100).toFixed(2)}"\n`;
    } else if (reportTab === 'balance') {
      csv = 'Category,Code,Account,USD,ZIG\n';
      balanceSheet.assetLines.forEach((l) => {
        csv += `Asset,${l.code},"${l.name}",${(l.amountUsdCents / 100).toFixed(2)},${(l.amountZigCents / 100).toFixed(2)}\n`;
      });
      balanceSheet.liabilityLines.forEach((l) => {
        csv += `Liability,${l.code},"${l.name}",${(l.amountUsdCents / 100).toFixed(2)},${(l.amountZigCents / 100).toFixed(2)}\n`;
      });
      balanceSheet.equityLines.forEach((l) => {
        csv += `Equity,${l.code},"${l.name}",${(l.amountUsdCents / 100).toFixed(2)},${(l.amountZigCents / 100).toFixed(2)}\n`;
      });
      csv += `Equity,,Net Income,${(balanceSheet.netIncomeUsdCents / 100).toFixed(2)},${(balanceSheet.netIncomeZigCents / 100).toFixed(2)}\n`;
    } else if (reportTab === 'trial') {
      csv = 'Code,Account,Debit USD,Credit USD,Debit ZIG,Credit ZIG\n';
      trialBalance.forEach((r) => {
        csv += `${r.code},"${r.name}",${(r.debitUsdCents / 100).toFixed(2)},${(r.creditUsdCents / 100).toFixed(2)},${(r.debitZigCents / 100).toFixed(2)},${(r.creditZigCents / 100).toFixed(2)}\n`;
      });
    } else if (reportTab === 'cashflow') {
      csv = 'Date,Account,Memo,Inflow USD,Outflow USD,Inflow ZIG,Outflow ZIG\n';
      cashFlow.movements.forEach((m) => {
        csv += `${m.date},"${m.accountName}","${m.memo}",${(m.inflowUsdCents / 100).toFixed(2)},${(m.outflowUsdCents / 100).toFixed(2)},${(m.inflowZigCents / 100).toFixed(2)},${(m.outflowZigCents / 100).toFixed(2)}\n`;
      });
    } else {
      csv = 'Ledger,Party,Current USD,1-30 Days USD,31-60 Days USD,61-90 Days USD,90+ Days USD,Total USD,Total ZIG\n';
      aging.arRows.forEach((r) => {
        csv += `AR,"${r.partyName}",${(r.buckets.currentUsdCents / 100).toFixed(2)},${(r.buckets.days1to30UsdCents / 100).toFixed(2)},${(r.buckets.days31to60UsdCents / 100).toFixed(2)},${(r.buckets.days61to90UsdCents / 100).toFixed(2)},${(r.buckets.days90PlusUsdCents / 100).toFixed(2)},${(r.buckets.totalUsdCents / 100).toFixed(2)},${(r.buckets.totalZigCents / 100).toFixed(2)}\n`;
      });
      aging.apRows.forEach((r) => {
        csv += `AP,"${r.partyName}",${(r.buckets.currentUsdCents / 100).toFixed(2)},${(r.buckets.days1to30UsdCents / 100).toFixed(2)},${(r.buckets.days31to60UsdCents / 100).toFixed(2)},${(r.buckets.days61to90UsdCents / 100).toFixed(2)},${(r.buckets.days90PlusUsdCents / 100).toFixed(2)},${(r.buckets.totalUsdCents / 100).toFixed(2)},${(r.buckets.totalZigCents / 100).toFixed(2)}\n`;
      });
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olcommz-${reportTab}-${reportTab === 'aging' ? agingAsOfDate : endDate}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-900">
            Financial Statements
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live Profit &amp; Loss, Balance Sheet, Trial Balance, Cash Flow, Aging, and Customer Statements in USD &amp; ZiG
          </p>
        </div>
        {reportTab !== 'statement' && (
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        )}
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(
            [
              ['pnl', 'Profit & Loss'],
              ['balance', 'Balance Sheet'],
              ['trial', 'Trial Balance'],
              ['cashflow', 'Cash Flow'],
              ['aging', 'AR & AP Aging'],
              ['statement', 'Customer Statements'],
            ] as Array<[ReportTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setReportTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                reportTab === id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {reportTab !== 'statement' && (
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {reportTab === 'pnl' && (
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setBasis('ACCRUAL')}
                className={`px-2.5 py-1 rounded ${
                  basis === 'ACCRUAL' ? 'bg-white text-slate-900 font-medium' : 'text-slate-600'
                }`}
              >
                Accrual
              </button>
              <button
                type="button"
                onClick={() => setBasis('CASH')}
                className={`px-2.5 py-1 rounded ${
                  basis === 'CASH' ? 'bg-white text-slate-900 font-medium' : 'text-slate-600'
                }`}
              >
                Cash Basis
              </button>
            </div>
          )}

          {(reportTab === 'pnl' || reportTab === 'cashflow') && (
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
            />
          )}
          {reportTab === 'aging' ? (
            <div className="flex items-center gap-2">
              <span className="text-slate-500">As of</span>
              <input
                type="date"
                value={agingAsOfDate}
                onChange={(e) => setAgingAsOfDate(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
              />
            </div>
          ) : (
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-md bg-white"
            />
          )}
          </div>
        )}
      </div>

      {/* Profit & Loss */}
      {reportTab === 'pnl' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Income Statement ({basis === 'ACCRUAL' ? 'Accrual Basis' : 'Cash Basis'})
            </h2>
            <span className="text-xs text-slate-500">
              {startDate} to {endDate}
            </span>
          </div>

          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="py-2.5 px-5 text-left font-medium">Account</th>
                <th className="py-2.5 px-5 text-right font-medium">USD</th>
                <th className="py-2.5 px-5 text-right font-medium">ZiG</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-slate-50/50 font-semibold text-slate-700">
                <td colSpan={3} className="py-2 px-5">
                  Income
                </td>
              </tr>
              {pnl.incomeLines.map((l) => (
                <tr key={l.accountId} className="border-b border-slate-100">
                  <td className="py-2 px-5 pl-8 text-slate-800">
                    {l.code} · {l.name}
                  </td>
                  <td className="py-2 px-5 text-right font-mono tabular-nums">
                    {formatUsd(l.amountUsdCents)}
                  </td>
                  <td className="py-2 px-5 text-right font-mono tabular-nums text-slate-600">
                    {formatZig(l.amountZigCents)}
                  </td>
                </tr>
              ))}
              <tr className="border-b border-slate-200 font-semibold text-slate-900">
                <td className="py-2.5 px-5">Total Income</td>
                <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                  {formatUsd(pnl.totalIncomeUsdCents)}
                </td>
                <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                  {formatZig(pnl.totalIncomeZigCents)}
                </td>
              </tr>

              {pnl.cogsLines.length > 0 && (
                <>
                  <tr className="bg-slate-50/50 font-semibold text-slate-700">
                    <td colSpan={3} className="py-2 px-5">
                      Cost of Goods Sold
                    </td>
                  </tr>
                  {pnl.cogsLines.map((l) => (
                    <tr key={l.accountId} className="border-b border-slate-100">
                      <td className="py-2 px-5 pl-8 text-slate-800">
                        {l.code} · {l.name}
                      </td>
                      <td className="py-2 px-5 text-right font-mono tabular-nums">
                        {formatUsd(l.amountUsdCents)}
                      </td>
                      <td className="py-2 px-5 text-right font-mono tabular-nums text-slate-600">
                        {formatZig(l.amountZigCents)}
                      </td>
                    </tr>
                  ))}
                </>
              )}

              <tr className="border-b border-slate-200 bg-[#F3F4F6]/70 font-semibold text-slate-900">
                <td className="py-2.5 px-5">Gross Profit</td>
                <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                  {formatUsd(pnl.grossProfitUsdCents)}
                </td>
                <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                  {formatZig(pnl.grossProfitZigCents)}
                </td>
              </tr>

              <tr className="bg-slate-50/50 font-semibold text-slate-700">
                <td colSpan={3} className="py-2 px-5">
                  Operating Expenses
                </td>
              </tr>
              {pnl.expenseLines.map((l) => (
                <tr key={l.accountId} className="border-b border-slate-100">
                  <td className="py-2 px-5 pl-8 text-slate-800">
                    {l.code} · {l.name}
                  </td>
                  <td className="py-2 px-5 text-right font-mono tabular-nums">
                    {formatUsd(l.amountUsdCents)}
                  </td>
                  <td className="py-2 px-5 text-right font-mono tabular-nums text-slate-600">
                    {formatZig(l.amountZigCents)}
                  </td>
                </tr>
              ))}
              {pnl.fxLines.map((l) => (
                <tr key={l.accountId} className="border-b border-slate-100">
                  <td className="py-2 px-5 pl-8 text-slate-800">
                    {l.code} · {l.name}
                  </td>
                  <td className="py-2 px-5 text-right font-mono tabular-nums">
                    {formatUsd(l.amountUsdCents)}
                  </td>
                  <td className="py-2 px-5 text-right font-mono tabular-nums text-slate-600">
                    {formatZig(l.amountZigCents)}
                  </td>
                </tr>
              ))}

              <tr className="bg-[#EEF5E7] font-bold text-slate-900 text-sm">
                <td className="py-3 px-5">Net Profit</td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-[#355616]">
                  {formatUsd(pnl.netProfitUsdCents)}
                </td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-[#355616]">
                  {formatZig(pnl.netProfitZigCents)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Balance Sheet */}
      {reportTab === 'balance' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Balance Sheet (As of {endDate})
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                bsBalanced ? 'text-[#16A34A]' : 'text-red-600'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {bsBalanced
                ? 'Assets = Liabilities + Equity (Verified)'
                : 'Accounting Equation Imbalance'}
            </span>
          </div>

          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="py-2.5 px-5 text-left font-medium">Account</th>
                <th className="py-2.5 px-5 text-right font-medium">USD</th>
                <th className="py-2.5 px-5 text-right font-medium">ZiG</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-slate-50/50 font-semibold text-slate-700">
                <td colSpan={3} className="py-2 px-5">
                  Assets
                </td>
              </tr>
              {balanceSheet.assetLines.map((l) => (
                <tr key={l.accountId} className="border-b border-slate-100">
                  <td className="py-2 px-5 pl-8 text-slate-800">
                    {l.code} · {l.name}
                  </td>
                  <td className="py-2 px-5 text-right font-mono tabular-nums">
                    {formatUsd(l.amountUsdCents)}
                  </td>
                  <td className="py-2 px-5 text-right font-mono tabular-nums text-slate-600">
                    {formatZig(l.amountZigCents)}
                  </td>
                </tr>
              ))}
              <tr className="border-b border-slate-200 bg-[#F3F4F6] font-bold text-slate-900">
                <td className="py-2.5 px-5">Total Assets</td>
                <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                  {formatUsd(balanceSheet.totalAssetsUsdCents)}
                </td>
                <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                  {formatZig(balanceSheet.totalAssetsZigCents)}
                </td>
              </tr>

              <tr className="bg-slate-50/50 font-semibold text-slate-700">
                <td colSpan={3} className="py-2 px-5">
                  Liabilities
                </td>
              </tr>
              {balanceSheet.liabilityLines.length === 0 ? (
                <tr className="border-b border-slate-100">
                  <td className="py-2 px-5 pl-8 text-slate-400">No open liabilities</td>
                  <td className="py-2 px-5 text-right font-mono tabular-nums">$0.00</td>
                  <td className="py-2 px-5 text-right font-mono tabular-nums text-slate-500">
                    ZiG 0.00
                  </td>
                </tr>
              ) : (
                balanceSheet.liabilityLines.map((l) => (
                  <tr key={l.accountId} className="border-b border-slate-100">
                    <td className="py-2 px-5 pl-8 text-slate-800">
                      {l.code} · {l.name}
                    </td>
                    <td className="py-2 px-5 text-right font-mono tabular-nums">
                      {formatUsd(l.amountUsdCents)}
                    </td>
                    <td className="py-2 px-5 text-right font-mono tabular-nums text-slate-600">
                      {formatZig(l.amountZigCents)}
                    </td>
                  </tr>
                ))
              )}

              <tr className="bg-slate-50/50 font-semibold text-slate-700">
                <td colSpan={3} className="py-2 px-5">
                  Equity
                </td>
              </tr>
              {balanceSheet.equityLines.map((l) => (
                <tr key={l.accountId} className="border-b border-slate-100">
                  <td className="py-2 px-5 pl-8 text-slate-800">
                    {l.code} · {l.name}
                  </td>
                  <td className="py-2 px-5 text-right font-mono tabular-nums">
                    {formatUsd(l.amountUsdCents)}
                  </td>
                  <td className="py-2 px-5 text-right font-mono tabular-nums text-slate-600">
                    {formatZig(l.amountZigCents)}
                  </td>
                </tr>
              ))}
              <tr className="border-b border-slate-100">
                <td className="py-2 px-5 pl-8 text-slate-800">Current Period Net Income</td>
                <td className="py-2 px-5 text-right font-mono tabular-nums">
                  {formatUsd(balanceSheet.netIncomeUsdCents)}
                </td>
                <td className="py-2 px-5 text-right font-mono tabular-nums text-slate-600">
                  {formatZig(balanceSheet.netIncomeZigCents)}
                </td>
              </tr>
              <tr className="bg-[#EEF5E7] font-bold text-slate-900">
                <td className="py-3 px-5">Total Liabilities &amp; Equity</td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-[#355616]">
                  {formatUsd(
                    balanceSheet.totalLiabilitiesUsdCents + balanceSheet.totalEquityUsdCents
                  )}
                </td>
                <td className="py-3 px-5 text-right font-mono tabular-nums text-[#355616]">
                  {formatZig(
                    balanceSheet.totalLiabilitiesZigCents + balanceSheet.totalEquityZigCents
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Trial Balance */}
      {reportTab === 'trial' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Trial Balance (As of {endDate})
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                tbBalanced ? 'text-[#16A34A]' : 'text-red-600'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {tbBalanced ? 'Debits = Credits (Zero Variance)' : 'Variance Detected'}
            </span>
          </div>

          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                <th className="py-2.5 px-5 text-left font-medium">Account</th>
                <th className="py-2.5 px-5 text-right font-medium">Debit (USD)</th>
                <th className="py-2.5 px-5 text-right font-medium">Credit (USD)</th>
                <th className="py-2.5 px-5 text-right font-medium">Debit (ZiG)</th>
                <th className="py-2.5 px-5 text-right font-medium">Credit (ZiG)</th>
              </tr>
            </thead>
            <tbody>
              {trialBalance.map((r) => (
                <tr key={r.accountId} className="border-b border-slate-100">
                  <td className="py-2.5 px-5 text-slate-900">
                    <span className="font-mono text-slate-500 mr-2">{r.code}</span>
                    {r.name}
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                    {r.debitUsdCents > 0 ? formatUsd(r.debitUsdCents) : '—'}
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                    {r.creditUsdCents > 0 ? formatUsd(r.creditUsdCents) : '—'}
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-600">
                    {r.debitZigCents > 0 ? formatZig(r.debitZigCents) : '—'}
                  </td>
                  <td className="py-2.5 px-5 text-right font-mono tabular-nums text-slate-600">
                    {r.creditZigCents > 0 ? formatZig(r.creditZigCents) : '—'}
                  </td>
                </tr>
              ))}
              <tr className="bg-[#EEF5E7] font-bold text-slate-900">
                <td className="py-3 px-5">Totals</td>
                <td className="py-3 px-5 text-right font-mono tabular-nums">
                  {formatUsd(tbDebitUsd)}
                </td>
                <td className="py-3 px-5 text-right font-mono tabular-nums">
                  {formatUsd(tbCreditUsd)}
                </td>
                <td className="py-3 px-5 text-right font-mono tabular-nums">
                  {formatZig(trialBalance.reduce((s, r) => s + r.debitZigCents, 0))}
                </td>
                <td className="py-3 px-5 text-right font-mono tabular-nums">
                  {formatZig(trialBalance.reduce((s, r) => s + r.creditZigCents, 0))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Cash Flow Summary */}
      {reportTab === 'cashflow' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Cash Inflows</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#16A34A] tabular-nums">
                {formatUsd(cashFlow.cashInflowsUsdCents)}
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {formatZig(cashFlow.cashInflowsZigCents)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Cash Outflows</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {formatUsd(cashFlow.cashOutflowsUsdCents)}
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {formatZig(cashFlow.cashOutflowsZigCents)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Ending Cash &amp; Bank Balances</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {formatUsd(cashFlow.usdCashEndingCents)} (USD)
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {formatZig(cashFlow.zigBankEndingCents)} (Bank ZiG)
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4 text-left font-medium">Date</th>
                  <th className="py-2.5 px-4 text-left font-medium">Account</th>
                  <th className="py-2.5 px-4 text-left font-medium">Description</th>
                  <th className="py-2.5 px-4 text-right font-medium">Inflow (USD)</th>
                  <th className="py-2.5 px-4 text-right font-medium">Outflow (USD)</th>
                </tr>
              </thead>
              <tbody>
                {cashFlow.movements.map((m, i) => (
                  <tr key={i} className="border-b border-slate-100 last:border-none">
                    <td className="py-2.5 px-4 text-slate-600">{m.date}</td>
                    <td className="py-2.5 px-4 text-slate-800">{m.accountName}</td>
                    <td className="py-2.5 px-4 text-slate-700">{m.memo}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#16A34A]">
                      {m.inflowUsdCents > 0 ? formatUsd(m.inflowUsdCents) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {m.outflowUsdCents > 0 ? formatUsd(m.outflowUsdCents) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* AR & AP Aging */}
      {reportTab === 'aging' && (
        <div className="space-y-5">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Total Open Receivables (AR)</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {formatUsd(aging.arTotals.totalUsdCents)}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                {formatZig(aging.arTotals.totalZigCents)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Past Due Receivables (1+ Days)</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#C62828] tabular-nums">
                {formatUsd(aging.arTotals.totalUsdCents - aging.arTotals.currentUsdCents)}
              </p>
              <p className="text-[11px] text-slate-500">
                {aging.arRows.length} customer{aging.arRows.length === 1 ? '' : 's'} with open balances
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Total Unpaid Payables (AP)</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {formatUsd(aging.apTotals.totalUsdCents)}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                {formatZig(aging.apTotals.totalZigCents)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Net Working AR − AP</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#436B1E] tabular-nums">
                {formatUsd(aging.arTotals.totalUsdCents - aging.apTotals.totalUsdCents)}
              </p>
              <p className="text-[11px] text-slate-500">As of {aging.asOfDate}</p>
            </div>
          </div>

          {/* Accounts Receivable Aging Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Accounts Receivable (AR) Aging by Customer
              </h2>
              <span className="text-xs text-slate-500">Click a customer to inspect open invoices</span>
            </div>
            {aging.arRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No unpaid customer receivables as of {aging.asOfDate}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                      <th className="py-2.5 px-4 text-left font-medium">Customer</th>
                      <th className="py-2.5 px-3 text-right font-medium">Current</th>
                      <th className="py-2.5 px-3 text-right font-medium">1–30 Days</th>
                      <th className="py-2.5 px-3 text-right font-medium">31–60 Days</th>
                      <th className="py-2.5 px-3 text-right font-medium">61–90 Days</th>
                      <th className="py-2.5 px-3 text-right font-medium">90+ Days</th>
                      <th className="py-2.5 px-4 text-right font-medium">Total (USD / ZiG)</th>
                      <th className="py-2.5 px-4 text-right font-medium">Statement</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aging.arRows.map((row) => {
                      const key = `ar_${row.partyId}`;
                      const isExpanded = Boolean(expandedPartyIds[key]);
                      return (
                        <React.Fragment key={row.partyId}>
                          <tr className="border-b border-slate-100 hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => togglePartyExpand(key)}
                                className="inline-flex items-center gap-1.5 font-medium text-slate-900 text-left hover:text-[#436B1E]"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                                )}
                                <span>{row.partyName}</span>
                                <span className="text-[11px] font-normal text-slate-400">
                                  ({row.items.length})
                                </span>
                              </button>
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                              {row.buckets.currentUsdCents > 0 ? formatUsd(row.buckets.currentUsdCents) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700">
                              {row.buckets.days1to30UsdCents > 0 ? formatUsd(row.buckets.days1to30UsdCents) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-orange-700">
                              {row.buckets.days31to60UsdCents > 0 ? formatUsd(row.buckets.days31to60UsdCents) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-red-600">
                              {row.buckets.days61to90UsdCents > 0 ? formatUsd(row.buckets.days61to90UsdCents) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-[#C62828] font-semibold">
                              {row.buckets.days90PlusUsdCents > 0 ? formatUsd(row.buckets.days90PlusUsdCents) : '—'}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums">
                              <div className="font-semibold text-slate-900">
                                {formatUsd(row.buckets.totalUsdCents)}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {formatZig(row.buckets.totalZigCents)}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setStatementCustomerId(row.partyId);
                                  setReportTab('statement');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#436B1E] bg-[#EEF5E7] hover:bg-[#e1eed5] rounded"
                              >
                                <FileSpreadsheet className="w-3 h-3" />
                                Statement
                              </button>
                            </td>
                          </tr>
                          {isExpanded &&
                            row.items.map((item) => (
                              <tr key={item.id} className="bg-slate-50/70 border-b border-slate-100 text-[11px]">
                                <td className="py-2 px-4 pl-10 text-slate-600">
                                  <span className="font-mono font-semibold text-[#C62828] mr-2">
                                    {item.reference}
                                  </span>
                                  Issued {formatShortDate(item.date)} · Due {formatShortDate(item.dueDate)}
                                </td>
                                <td colSpan={5} className="py-2 px-3 text-right text-slate-500">
                                  {item.daysPastDue === 0 ? 'Current' : `${item.daysPastDue} days past due`}
                                </td>
                                <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-800">
                                  {formatUsd(item.balanceUsdCents)} · {formatZig(item.balanceZigCents)}
                                </td>
                                <td />
                              </tr>
                            ))}
                        </React.Fragment>
                      );
                    })}
                    <tr className="bg-[#EEF5E7] font-bold text-slate-900">
                      <td className="py-3 px-4">Total Receivables</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatUsd(aging.arTotals.currentUsdCents)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatUsd(aging.arTotals.days1to30UsdCents)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatUsd(aging.arTotals.days31to60UsdCents)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatUsd(aging.arTotals.days61to90UsdCents)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatUsd(aging.arTotals.days90PlusUsdCents)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#355616]">
                        {formatUsd(aging.arTotals.totalUsdCents)}
                      </td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Accounts Payable Aging Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Accounts Payable (AP) Aging by Vendor
              </h2>
              <span className="text-xs text-slate-500">Unpaid vendor bills as of {aging.asOfDate}</span>
            </div>
            {aging.apRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No unpaid vendor bills as of {aging.asOfDate}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                      <th className="py-2.5 px-4 text-left font-medium">Vendor</th>
                      <th className="py-2.5 px-3 text-right font-medium">Current</th>
                      <th className="py-2.5 px-3 text-right font-medium">1–30 Days</th>
                      <th className="py-2.5 px-3 text-right font-medium">31–60 Days</th>
                      <th className="py-2.5 px-3 text-right font-medium">61–90 Days</th>
                      <th className="py-2.5 px-3 text-right font-medium">90+ Days</th>
                      <th className="py-2.5 px-4 text-right font-medium">Total (USD / ZiG)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aging.apRows.map((row) => {
                      const key = `ap_${row.partyId}`;
                      const isExpanded = Boolean(expandedPartyIds[key]);
                      return (
                        <React.Fragment key={row.partyId}>
                          <tr className="border-b border-slate-100 hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => togglePartyExpand(key)}
                                className="inline-flex items-center gap-1.5 font-medium text-slate-900 text-left hover:text-[#436B1E]"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                                )}
                                <span>{row.partyName}</span>
                                <span className="text-[11px] font-normal text-slate-400">
                                  ({row.items.length})
                                </span>
                              </button>
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                              {row.buckets.currentUsdCents > 0 ? formatUsd(row.buckets.currentUsdCents) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700">
                              {row.buckets.days1to30UsdCents > 0 ? formatUsd(row.buckets.days1to30UsdCents) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-orange-700">
                              {row.buckets.days31to60UsdCents > 0 ? formatUsd(row.buckets.days31to60UsdCents) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-red-600">
                              {row.buckets.days61to90UsdCents > 0 ? formatUsd(row.buckets.days61to90UsdCents) : '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-[#C62828] font-semibold">
                              {row.buckets.days90PlusUsdCents > 0 ? formatUsd(row.buckets.days90PlusUsdCents) : '—'}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums">
                              <div className="font-semibold text-slate-900">
                                {formatUsd(row.buckets.totalUsdCents)}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {formatZig(row.buckets.totalZigCents)}
                              </div>
                            </td>
                          </tr>
                          {isExpanded &&
                            row.items.map((item) => (
                              <tr key={item.id} className="bg-slate-50/70 border-b border-slate-100 text-[11px]">
                                <td className="py-2 px-4 pl-10 text-slate-600">
                                  <span className="font-mono font-medium text-slate-800 mr-2">
                                    {item.reference}
                                  </span>
                                  Bill Date {formatShortDate(item.date)}
                                </td>
                                <td colSpan={5} className="py-2 px-3 text-right text-slate-500">
                                  {item.daysPastDue === 0 ? 'Current' : `${item.daysPastDue} days open`}
                                </td>
                                <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-800">
                                  {formatUsd(item.balanceUsdCents)} · {formatZig(item.balanceZigCents)}
                                </td>
                              </tr>
                            ))}
                        </React.Fragment>
                      );
                    })}
                    <tr className="bg-[#EEF5E7] font-bold text-slate-900">
                      <td className="py-3 px-4">Total Payables</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatUsd(aging.apTotals.currentUsdCents)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatUsd(aging.apTotals.days1to30UsdCents)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatUsd(aging.apTotals.days31to60UsdCents)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatUsd(aging.apTotals.days61to90UsdCents)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatUsd(aging.apTotals.days90PlusUsdCents)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#355616]">
                        {formatUsd(aging.apTotals.totalUsdCents)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Customer Statements */}
      {reportTab === 'statement' && (
        <CustomerStatementPanel
          initialCustomerId={statementCustomerId}
          onPreviewInvoice={onPreviewInvoice}
          onRecordPayment={onRecordPayment}
        />
      )}
    </div>
  );
}
