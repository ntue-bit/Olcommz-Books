import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Download,
  EyeOff,
  FileSpreadsheet,
  Link2,
  Link2Off,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteBankTransaction,
  getBankMatchSuggestions,
  ignoreBankTransaction,
  importBankStatementRows,
  matchBankTransactionToJe,
  reconcileBankTxAsBillPayment,
  reconcileBankTxAsExpense,
  reconcileBankTxAsInvoicePayment,
  reconcileBankTxAsManualJe,
  unmatchBankTransaction,
} from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import type { BankMatchSuggestion, BankTransaction } from '../types/accounting.ts';
import {
  formatFxRate,
  formatShortDate,
  formatUsd,
  formatZig,
} from '../utils/currency.ts';
import { buildSampleBankCsv, parseBankStatementCsv } from '../utils/csvParser.ts';

export function BankReconciliationPanel() {
  const { db, data, mutate } = useBooks();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedAccountId, setSelectedAccountId] = useState<'acc_bank_zig' | 'acc_cash_usd'>(
    'acc_bank_zig'
  );
  const [statusFilter, setStatusFilter] = useState<'UNMATCHED' | 'MATCHED' | 'IGNORED' | 'ALL'>(
    'UNMATCHED'
  );
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteCsvText, setPasteCsvText] = useState('');

  // Categorize / Post modal state
  const [activeTx, setActiveTx] = useState<BankTransaction | null>(null);
  const [catMode, setCatMode] = useState<'INVOICE' | 'BILL' | 'EXPENSE' | 'MANUAL'>('EXPENSE');
  const [catInvoiceId, setCatInvoiceId] = useState('');
  const [catBillId, setCatBillId] = useState('');
  const [catExpenseAccId, setCatExpenseAccId] = useState('acc_fuel');
  const [catVendorId, setCatVendorId] = useState('');
  const [catCounterAccId, setCatCounterAccId] = useState('acc_cash_usd');
  const [catMemo, setCatMemo] = useState('');
  const [catFxStr, setCatFxStr] = useState('33');
  const [catSettleFull, setCatSettleFull] = useState(false);

  const accounts = data?.accounts ?? [];
  const bankTransactions = data?.bankTransactions ?? [];
  const invoices = data?.invoices ?? [];
  const expenses = data?.expenses ?? [];
  const vendors = data?.vendors ?? [];

  const isZigAccount = selectedAccountId === 'acc_bank_zig';
  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);
  const formatNative = (cents: number) => (isZigAccount ? formatZig(cents) : formatUsd(cents));

  const accountTx = useMemo(
    () => bankTransactions.filter((tx) => tx.accountId === selectedAccountId),
    [bankTransactions, selectedAccountId]
  );

  const counts = useMemo(
    () => ({
      unmatched: accountTx.filter((t) => t.status === 'UNMATCHED').length,
      matched: accountTx.filter((t) => t.status === 'MATCHED').length,
      ignored: accountTx.filter((t) => t.status === 'IGNORED').length,
    }),
    [accountTx]
  );

  const visibleTx = useMemo(
    () =>
      accountTx.filter((t) => (statusFilter === 'ALL' ? true : t.status === statusFilter)),
    [accountTx, statusFilter]
  );

  const suggestionsMap = useMemo(() => {
    const map = new Map<string, BankMatchSuggestion[]>();
    if (!db) return map;
    for (const tx of visibleTx) {
      if (tx.status === 'UNMATCHED') {
        map.set(tx.id, getBankMatchSuggestions(db, tx.id));
      }
    }
    return map;
  }, [db, visibleTx]);

  const openInvoices = useMemo(
    () =>
      invoices.filter(
        (inv) =>
          inv.status !== 'DRAFT' &&
          inv.status !== 'VOID' &&
          inv.status !== 'PAID' &&
          inv.totalUsdCents - inv.paidUsdCents - (inv.creditedUsdCents ?? 0) > 0
      ),
    [invoices]
  );

  const unpaidBills = useMemo(() => expenses.filter((e) => e.status === 'UNPAID'), [expenses]);
  const expenseAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'EXPENSE' || a.type === 'COGS'),
    [accounts]
  );

  if (!data || !db) return null;
  const { settings } = data;

  const runCsvImportText = async (csvText: string) => {
    setBanner(null);
    try {
      const parsed = parseBankStatementCsv(csvText);
      const res = await mutate((database) =>
        importBankStatementRows(database, {
          accountId: selectedAccountId,
          rows: parsed,
        })
      );
      setBanner({
        type: 'ok',
        text: `Imported ${res.imported} statement transaction${res.imported === 1 ? '' : 's'}${
          res.skippedDuplicates > 0 ? ` (${res.skippedDuplicates} duplicate skipped)` : ''
        }.`,
      });
      setStatusFilter('UNMATCHED');
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to parse bank CSV.',
      });
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    await runCsvImportText(text);
  };

  const handleDownloadSampleCsv = () => {
    const csv = buildSampleBankCsv(isZigAccount ? 'ZIG' : 'USD');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `olcommz-sample-${isZigAccount ? 'zig-bank' : 'usd-cash'}-statement.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleQuickSuggestion = async (tx: BankTransaction, sug: BankMatchSuggestion) => {
    setBanner(null);
    try {
      if (sug.kind === 'JOURNAL') {
        await mutate((database) => matchBankTransactionToJe(database, tx.id, sug.id));
        setBanner({ type: 'ok', text: `Matched statement line to ${sug.label}.` });
      } else if (sug.kind === 'INVOICE') {
        await mutate((database) =>
          reconcileBankTxAsInvoicePayment(database, {
            bankTxId: tx.id,
            invoiceId: sug.id,
            fxRateMicros: settings.defaultFxRateMicros,
          })
        );
        setBanner({ type: 'ok', text: `Recorded Receipt & reconciled against ${sug.label}.` });
      } else if (sug.kind === 'BILL') {
        await mutate((database) => reconcileBankTxAsBillPayment(database, tx.id, sug.id));
        setBanner({ type: 'ok', text: `Paid vendor bill & reconciled: ${sug.label}.` });
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not apply match.',
      });
    }
  };

  const openCategorizeModal = (tx: BankTransaction) => {
    setActiveTx(tx);
    setCatMemo(tx.description);
    setCatFxStr(formatFxRate(settings.defaultFxRateMicros));
    setCatSettleFull(false);
    if (tx.amountCents > 0) {
      setCatMode(openInvoices.length > 0 ? 'INVOICE' : 'MANUAL');
      setCatInvoiceId(openInvoices[0]?.id ?? '');
      setCatCounterAccId('acc_equity');
    } else {
      setCatMode('EXPENSE');
      setCatExpenseAccId(expenseAccounts[0]?.id ?? 'acc_fuel');
      setCatVendorId('');
      setCatBillId(unpaidBills[0]?.id ?? '');
      setCatCounterAccId(selectedAccountId === 'acc_bank_zig' ? 'acc_cash_usd' : 'acc_bank_zig');
    }
  };

  const handleSubmitCategorize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTx) return;
    setBanner(null);
    const fxRateMicros = Math.round((Number.parseFloat(catFxStr) || 33) * 1_000_000);
    try {
      if (catMode === 'INVOICE') {
        if (!catInvoiceId) throw new Error('Select an open invoice.');
        await mutate((database) =>
          reconcileBankTxAsInvoicePayment(database, {
            bankTxId: activeTx.id,
            invoiceId: catInvoiceId,
            fxRateMicros,
            settleFullRemaining: catSettleFull,
          })
        );
      } else if (catMode === 'BILL') {
        if (!catBillId) throw new Error('Select an unpaid vendor bill.');
        await mutate((database) => reconcileBankTxAsBillPayment(database, activeTx.id, catBillId));
      } else if (catMode === 'EXPENSE') {
        await mutate((database) =>
          reconcileBankTxAsExpense(database, {
            bankTxId: activeTx.id,
            categoryAccountId: catExpenseAccId,
            vendorId: catVendorId || null,
            fxRateMicros,
            description: catMemo,
          })
        );
      } else {
        await mutate((database) =>
          reconcileBankTxAsManualJe(database, {
            bankTxId: activeTx.id,
            counterAccountId: catCounterAccId,
            fxRateMicros,
            memo: catMemo,
          })
        );
      }
      setActiveTx(null);
      setBanner({ type: 'ok', text: 'Statement transaction posted and reconciled.' });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to reconcile transaction.',
      });
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Header Controls Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Bank / Cash Account
            </label>
            <select
              value={selectedAccountId}
              onChange={(e) =>
                setSelectedAccountId(e.target.value as 'acc_bank_zig' | 'acc_cash_usd')
              }
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-900"
            >
              <option value="acc_bank_zig">1010 · TN Cybertech Bank (ZiG)</option>
              <option value="acc_cash_usd">1000 · Cash on Hand (USD)</option>
            </select>
          </div>

          <div className="pl-4 border-l border-slate-200">
            <div className="text-[11px] text-slate-500">Ledger Book Balance</div>
            <div className="font-mono tabular-nums text-sm font-semibold text-slate-900">
              {selectedAccount
                ? isZigAccount
                  ? formatZig(selectedAccount.balanceZigCents)
                  : formatUsd(selectedAccount.balanceUsdCents)
                : '—'}
            </div>
          </div>

          <div className="pl-4 border-l border-slate-200 flex items-center gap-4 text-xs">
            <div>
              <span className="text-slate-500">Unmatched: </span>
              <span className="font-mono font-semibold text-amber-700">{counts.unmatched}</span>
            </div>
            <div>
              <span className="text-slate-500">Matched: </span>
              <span className="font-mono font-semibold text-[#16A34A]">{counts.matched}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadSampleCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Sample CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setPasteCsvText(buildSampleBankCsv(isZigAccount ? 'ZIG' : 'USD'));
              setShowPasteModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Paste CSV
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Bank CSV
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-3.5 py-2.5 text-xs rounded-md border flex items-center justify-between ${
            banner.type === 'ok'
              ? 'bg-[#EEF5E7] border-[#436B1E]/30 text-[#355616]'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-current opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit text-xs">
        {(
          [
            ['UNMATCHED', `Unmatched (${counts.unmatched})`],
            ['MATCHED', `Matched (${counts.matched})`],
            ['IGNORED', `Ignored (${counts.ignored})`],
            ['ALL', `All (${accountTx.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setStatusFilter(key)}
            className={`px-3 py-1.5 font-medium rounded-md ${
              statusFilter === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Statement Rows */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {visibleTx.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800">
              {accountTx.length === 0
                ? 'No bank statement transactions imported yet'
                : `No ${statusFilter.toLowerCase()} transactions`}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Upload a CSV statement from TN Cybertech Bank or your USD cash sheet with Date,
              Description, and Amount (or Debit/Credit) columns to auto-match against ledger entries.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleTx.map((tx) => {
              const isInflow = tx.amountCents > 0;
              const suggestions = suggestionsMap.get(tx.id) ?? [];
              return (
                <div key={tx.id} className="p-4 hover:bg-slate-50/50 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono text-slate-500">
                          {formatShortDate(tx.txDate)}
                        </span>
                        <span className="font-medium text-slate-900">{tx.description}</span>
                        {tx.reference && (
                          <span className="font-mono text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            {tx.reference}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {tx.status === 'MATCHED' && (
                          <span className="inline-flex items-center gap-1 text-[#16A34A] font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Reconciled to {tx.matchedEntryNumber ?? 'Ledger Entry'}
                          </span>
                        )}
                        {tx.status === 'IGNORED' && (
                          <span className="text-slate-400">Ignored from reconciliation</span>
                        )}
                        {tx.status === 'UNMATCHED' && (
                          <span className="text-amber-700 font-medium">
                            {isInflow ? 'Deposit / Inflow' : 'Withdrawal / Outflow'} — needs match
                            or posting
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`font-mono tabular-nums text-sm font-semibold ${
                          isInflow ? 'text-[#16A34A]' : 'text-slate-900'
                        }`}
                      >
                        {isInflow ? '+' : '-'}
                        {formatNative(Math.abs(tx.amountCents))}
                      </span>

                      {tx.status === 'UNMATCHED' && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openCategorizeModal(tx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded"
                          >
                            <ArrowRightLeft className="w-3 h-3" />
                            Categorize &amp; Post
                          </button>
                          <button
                            type="button"
                            title="Ignore row"
                            onClick={() => mutate((d) => ignoreBankTransaction(d, tx.id))}
                            className="p-1.5 text-slate-400 hover:text-slate-700 border border-slate-200 rounded"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete imported row"
                            onClick={() => mutate((d) => deleteBankTransaction(d, tx.id))}
                            className="p-1.5 text-slate-400 hover:text-red-600 border border-slate-200 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {tx.status !== 'UNMATCHED' && (
                        <button
                          type="button"
                          onClick={() => mutate((d) => unmatchBankTransaction(d, tx.id))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded"
                        >
                          <Link2Off className="w-3 h-3" />
                          Unmatch
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Smart Match Suggestions */}
                  {tx.status === 'UNMATCHED' && suggestions.length > 0 && (
                    <div className="bg-[#EEF5E7]/70 border border-[#436B1E]/20 rounded-md p-2.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#355616]">
                        <Sparkles className="w-3 h-3" />
                        Suggested Ledger &amp; Document Matches
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {suggestions.slice(0, 3).map((sug) => (
                          <button
                            key={`${sug.kind}-${sug.id}`}
                            type="button"
                            onClick={() => handleQuickSuggestion(tx, sug)}
                            className="inline-flex items-center gap-2 px-2.5 py-1 text-[11px] bg-white border border-[#436B1E]/30 hover:border-[#436B1E] text-slate-800 rounded"
                          >
                            <Link2 className="w-3 h-3 text-[#436B1E]" />
                            <span className="font-medium">{sug.label}</span>
                            <span className="font-mono text-slate-500">
                              {formatNative(Math.abs(sug.amountCents))} · {formatShortDate(sug.date)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Paste CSV Modal */}
      {showPasteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Paste CSV Bank Statement ({isZigAccount ? 'ZiG Account' : 'USD Cash'})
              </h3>
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                Supported columns: <span className="font-mono">Date, Description, Reference, Debit, Credit</span> or <span className="font-mono">Date, Description, Amount</span>.
              </p>
              <textarea
                rows={7}
                value={pasteCsvText}
                onChange={(e) => setPasteCsvText(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-[11px]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasteModal(false)}
                  className="px-3.5 py-2 bg-slate-100 text-slate-700 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await runCsvImportText(pasteCsvText);
                    setShowPasteModal(false);
                  }}
                  className="px-4 py-2 bg-[#436B1E] text-white font-medium rounded-md"
                >
                  Import Rows
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Categorize & Post Modal */}
      {activeTx && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Reconcile Bank Statement Line
              </h3>
              <button
                type="button"
                onClick={() => setActiveTx(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitCategorize} className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between">
                <div>
                  <div className="font-medium text-slate-900">{activeTx.description}</div>
                  <div className="text-[11px] text-slate-500">
                    {formatShortDate(activeTx.txDate)}
                    {activeTx.reference ? ` · Ref: ${activeTx.reference}` : ''}
                  </div>
                </div>
                <div className="font-mono font-semibold text-sm text-slate-900">
                  {activeTx.amountCents > 0 ? '+' : '-'}
                  {formatNative(Math.abs(activeTx.amountCents))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {activeTx.amountCents > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setCatMode('INVOICE')}
                      className={`py-2 px-3 rounded border font-medium ${
                        catMode === 'INVOICE'
                          ? 'bg-[#EEF5E7] border-[#436B1E] text-[#355616]'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      Settle Customer Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatMode('MANUAL')}
                      className={`py-2 px-3 rounded border font-medium ${
                        catMode === 'MANUAL'
                          ? 'bg-[#EEF5E7] border-[#436B1E] text-[#355616]'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      Transfer / Capital / Other
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setCatMode('EXPENSE')}
                      className={`py-2 px-3 rounded border font-medium ${
                        catMode === 'EXPENSE'
                          ? 'bg-[#EEF5E7] border-[#436B1E] text-[#355616]'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      Record Expense
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatMode('BILL')}
                      className={`py-2 px-3 rounded border font-medium ${
                        catMode === 'BILL'
                          ? 'bg-[#EEF5E7] border-[#436B1E] text-[#355616]'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      Pay Unpaid Vendor Bill
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatMode('MANUAL')}
                      className={`col-span-2 py-2 px-3 rounded border font-medium ${
                        catMode === 'MANUAL'
                          ? 'bg-[#EEF5E7] border-[#436B1E] text-[#355616]'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      Bank Transfer / Owner Draw / Manual Counter-Account
                    </button>
                  </>
                )}
              </div>

              {catMode === 'INVOICE' && (
                <div className="space-y-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Open Invoice</label>
                    <select
                      required
                      value={catInvoiceId}
                      onChange={(e) => setCatInvoiceId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                    >
                      <option value="">Select invoice...</option>
                      {openInvoices.map((inv) => {
                        const rem =
                          inv.totalUsdCents - inv.paidUsdCents - (inv.creditedUsdCents ?? 0);
                        return (
                          <option key={inv.id} value={inv.id}>
                            #{inv.invoiceNumber} · {inv.customerName} (Due {formatUsd(rem)})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <label className="flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={catSettleFull}
                      onChange={(e) => setCatSettleFull(e.target.checked)}
                    />
                    <span>Settle full remaining invoice balance (record FX difference if any)</span>
                  </label>
                </div>
              )}

              {catMode === 'BILL' && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unpaid Vendor Bill</label>
                  <select
                    required
                    value={catBillId}
                    onChange={(e) => setCatBillId(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Select unpaid bill...</option>
                    {unpaidBills.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.vendorName ?? 'Vendor'} · {b.description} ({formatUsd(b.amountUsdCents)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {catMode === 'EXPENSE' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Expense Category
                    </label>
                    <select
                      value={catExpenseAccId}
                      onChange={(e) => setCatExpenseAccId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                    >
                      {expenseAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} · {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Vendor (Optional)</label>
                    <select
                      value={catVendorId}
                      onChange={(e) => setCatVendorId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                    >
                      <option value="">— No vendor —</option>
                      {vendors.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {catMode === 'MANUAL' && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Counter Account</label>
                  <select
                    value={catCounterAccId}
                    onChange={(e) => setCatCounterAccId(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    {accounts
                      .filter((a) => a.id !== selectedAccountId)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} · {a.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">1 USD = ZiG</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={catFxStr}
                    onChange={(e) => setCatFxStr(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Memo / Description</label>
                  <input
                    required
                    value={catMemo}
                    onChange={(e) => setCatMemo(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTx(null)}
                  className="px-3.5 py-2 bg-slate-100 text-slate-700 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#436B1E] text-white font-medium rounded-md"
                >
                  Post &amp; Reconcile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
