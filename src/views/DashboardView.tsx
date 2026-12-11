import React from 'react';
import { ArrowUpRight, AlertTriangle, CreditCard, FileText, Package } from 'lucide-react';
import { getProfitAndLoss } from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import { formatShortDate, formatUsd, formatZig, todayIso, usdCentsToZigCents } from '../utils/currency.ts';
import type { Invoice } from '../types/accounting.ts';

interface DashboardViewProps {
  onNavigate: (tab: string) => void;
  onNewInvoice: () => void;
  onViewInvoice: (inv: Invoice) => void;
  onRecordPayment: (inv: Invoice) => void;
}

export function DashboardView({
  onNavigate,
  onNewInvoice,
  onViewInvoice,
  onRecordPayment,
}: DashboardViewProps) {
  const { db, data } = useBooks();
  if (!db || !data) return null;

  const { accounts, invoices, items, journalEntries, settings } = data;
  const today = todayIso();
  const monthStart = `${today.slice(0, 7)}-01`;
  const pnlAll = getProfitAndLoss(db, '2020-01-01', '2099-12-31', 'ACCRUAL');

  const cashUsdAcc = accounts.find((a) => a.id === 'acc_cash_usd');
  const bankZigAcc = accounts.find((a) => a.id === 'acc_bank_zig');
  const arAcc = accounts.find((a) => a.id === 'acc_ar');

  const openInvoices = invoices.filter(
    (i) => i.status === 'SENT' || i.status === 'PARTIAL' || i.status === 'OVERDUE'
  );
  const lowStockItems = items.filter(
    (it) => it.itemType === 'PRODUCT' && it.stockQty <= it.reorderLevel
  );

  // Build simple monthly bar comparison from posted invoices & expenses
  const monthlyIncomeUsd = pnlAll.totalIncomeUsdCents;
  const monthlyOutflowUsd = pnlAll.totalCogsUsdCents + pnlAll.totalExpensesUsdCents;
  const maxBar = Math.max(monthlyIncomeUsd, monthlyOutflowUsd, 10_000);

  return (
    <div className="space-y-6">
      {/* Top Action Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-900">
            Financial Overview
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {settings.companyName} · Base USD with 1 USD = {(settings.defaultFxRateMicros / 1_000_000).toFixed(0)} ZiG · Month starting {formatShortDate(monthStart)}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            View Financial Statements
          </button>
          <button
            type="button"
            onClick={onNewInvoice}
            className="px-4 py-2 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Create Invoice
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Accounts Receivable</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatUsd(arAcc?.balanceUsdCents ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatZig(arAcc?.balanceZigCents ?? 0)} · {openInvoices.length} open
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">USD Cash &amp; TN Cybertech Bank</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatUsd(cashUsdAcc?.balanceUsdCents ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatZig(bankZigAcc?.balanceZigCents ?? 0)} (Bank)
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Recognized Revenue (Accrual)</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatUsd(pnlAll.totalIncomeUsdCents)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatZig(pnlAll.totalIncomeZigCents)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Net Profit (After COGS &amp; Expenses)</p>
          <p
            className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
              pnlAll.netProfitUsdCents >= 0 ? 'text-[#436B1E]' : 'text-red-600'
            }`}
          >
            {formatUsd(pnlAll.netProfitUsdCents)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatZig(pnlAll.netProfitZigCents)}
          </p>
        </div>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Open Invoices & Cash Flow */}
        <div className="lg:col-span-2 space-y-5">
          {/* Open Invoices */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-slate-500" />
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Invoices Awaiting Payment
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('sales')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#436B1E] hover:underline"
              >
                All Invoices
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {openInvoices.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-slate-600">All posted invoices are paid in full.</p>
                <button
                  type="button"
                  onClick={onNewInvoice}
                  className="mt-3 px-3.5 py-1.5 text-xs font-medium text-white bg-[#436B1E] rounded-md"
                >
                  Create New Invoice
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/60">
                      <th className="py-2.5 px-4 text-left font-medium">Invoice</th>
                      <th className="py-2.5 px-4 text-left font-medium">Customer</th>
                      <th className="py-2.5 px-4 text-left font-medium">Status</th>
                      <th className="py-2.5 px-4 text-right font-medium">Balance (USD / ZiG)</th>
                      <th className="py-2.5 px-4 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {openInvoices.map((inv) => {
                      const remUsd = inv.totalUsdCents - inv.paidUsdCents;
                      const remZig = usdCentsToZigCents(remUsd, inv.fxRateMicros);
                      return (
                        <tr
                          key={inv.id}
                          className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                        >
                          <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                            #{inv.invoiceNumber}
                          </td>
                          <td className="py-2.5 px-4 text-slate-800">{inv.customerName}</td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`font-medium ${
                                inv.status === 'OVERDUE'
                                  ? 'text-red-600'
                                  : inv.status === 'PARTIAL'
                                    ? 'text-amber-600'
                                    : 'text-slate-700'
                              }`}
                            >
                              {inv.status}
                            </span>
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span className="text-slate-500">{formatShortDate(inv.dueDate)}</span>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            <div className="font-medium text-slate-900">{formatUsd(remUsd)}</div>
                            <div className="text-[11px] text-slate-500">{formatZig(remZig)}</div>
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onViewInvoice(inv)}
                              className="text-xs font-medium text-slate-600 hover:text-slate-900 mr-3"
                            >
                              Preview
                            </button>
                            <button
                              type="button"
                              onClick={() => onRecordPayment(inv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#436B1E] bg-[#EEF5E7] hover:bg-[#e1eed5] rounded"
                            >
                              <CreditCard className="w-3 h-3" />
                              Pay
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Income vs Costs Visual */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Income vs. Costs Breakdown
                </h2>
                <p className="text-xs text-slate-500">
                  Accrual revenue compared against COGS and operating expenses
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                Gross Margin:{' '}
                {pnlAll.totalIncomeUsdCents > 0
                  ? `${Math.round((pnlAll.grossProfitUsdCents / pnlAll.totalIncomeUsdCents) * 100)}%`
                  : '0%'}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-700 font-medium">Revenue</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatUsd(pnlAll.totalIncomeUsdCents)}
                  </span>
                </div>
                <div className="h-3 bg-slate-100 rounded overflow-hidden">
                  <div
                    className="h-full bg-[#436B1E] rounded transition-all"
                    style={{
                      width: `${Math.min(100, Math.round((pnlAll.totalIncomeUsdCents / maxBar) * 100))}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-700 font-medium">Cost of Goods Sold (Inventory)</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatUsd(pnlAll.totalCogsUsdCents)}
                  </span>
                </div>
                <div className="h-3 bg-slate-100 rounded overflow-hidden">
                  <div
                    className="h-full bg-amber-600 rounded transition-all"
                    style={{
                      width: `${Math.min(100, Math.round((pnlAll.totalCogsUsdCents / maxBar) * 100))}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-700 font-medium">Operating Expenses</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatUsd(pnlAll.totalExpensesUsdCents)}
                  </span>
                </div>
                <div className="h-3 bg-slate-100 rounded overflow-hidden">
                  <div
                    className="h-full bg-slate-600 rounded transition-all"
                    style={{
                      width: `${Math.min(100, Math.round((pnlAll.totalExpensesUsdCents / maxBar) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Inventory Alerts & Recent GL Entries */}
        <div className="space-y-5">
          {/* Inventory Snapshot */}
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-slate-500" />
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Inventory Status
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-medium text-[#436B1E] hover:underline"
              >
                Manage Stock
              </button>
            </div>

            {lowStockItems.length > 0 ? (
              <div className="space-y-2">
                {lowStockItems.map((it) => (
                  <div
                    key={it.id}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-none"
                  >
                    <div className="flex items-center gap-1.5 text-amber-700">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{it.name}</span>
                    </div>
                    <span className="font-mono tabular-nums text-slate-700">
                      {it.stockQty} left
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {items
                  .filter((i) => i.itemType === 'PRODUCT')
                  .map((it) => (
                    <div
                      key={it.id}
                      className="flex items-center justify-between py-1.5 border-b border-slate-100 last:border-none"
                    >
                      <span className="text-slate-700">{it.name}</span>
                      <span className="font-mono tabular-nums text-slate-900 font-medium">
                        {it.stockQty} units
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Recent Automated Ledger Postings */}
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Recent Ledger Postings
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('accounting')}
                className="text-xs font-medium text-[#436B1E] hover:underline"
              >
                General Ledger
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              {journalEntries.slice(0, 5).map((je) => {
                const amtUsd = je.lines.reduce((s, l) => s + l.debitUsdCents, 0);
                return (
                  <div
                    key={je.id}
                    className="py-1.5 border-b border-slate-100 last:border-none"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-medium text-slate-900">
                        {je.entryNumber}
                      </span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {formatUsd(amtUsd)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{je.memo}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
