import React, { useState } from 'react';
import { CheckCircle2, Circle, Plus, Trash2, X } from 'lucide-react';
import {
  createAccount,
  postManualJournalEntry,
  toggleJournalReconciled,
} from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import type { AccountType } from '../types/accounting.ts';
import { formatFxRate, formatShortDate, formatUsd, formatZig, todayIso } from '../utils/currency.ts';
import { BankReconciliationPanel } from '../components/BankReconciliationPanel.tsx';

export function AccountingView({ initialSubTab }: { initialSubTab?: 'ledger' | 'coa' | 'reconcile' }) {
  const { data, mutate } = useBooks();
  const [subTab, setSubTab] = useState<'ledger' | 'coa' | 'reconcile'>(initialSubTab ?? 'ledger');

  React.useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [showJeModal, setShowJeModal] = useState(false);
  const [showAccModal, setShowAccModal] = useState(false);

  const [accForm, setAccForm] = useState({
    code: '',
    name: '',
    type: 'EXPENSE' as AccountType,
    currencyCode: 'MULTI' as 'USD' | 'ZIG' | 'MULTI',
  });

  const [jeForm, setJeForm] = useState({
    entryDate: todayIso(),
    memo: '',
    fxRateStr: '33',
    lines: [
      { accountId: 'acc_cash_usd', debitStr: '0.00', creditStr: '0.00', lineMemo: '' },
      { accountId: 'acc_equity', debitStr: '0.00', creditStr: '0.00', lineMemo: '' },
    ],
  });
  const [err, setErr] = useState<string | null>(null);

  if (!data) return null;
  const { accounts, journalEntries, settings } = data;

  const filteredEntries = journalEntries.filter(
    (je) => sourceFilter === 'ALL' || je.sourceType === sourceFilter
  );

  const openJeModal = () => {
    setErr(null);
    setJeForm({
      entryDate: todayIso(),
      memo: '',
      fxRateStr: formatFxRate(settings.defaultFxRateMicros),
      lines: [
        { accountId: accounts[0]?.id ?? 'acc_cash_usd', debitStr: '0.00', creditStr: '0.00', lineMemo: '' },
        { accountId: accounts[5]?.id ?? 'acc_equity', debitStr: '0.00', creditStr: '0.00', lineMemo: '' },
      ],
    });
    setShowJeModal(true);
  };

  const totalDebitCents = jeForm.lines.reduce(
    (s, l) => s + Math.round((Number.parseFloat(l.debitStr) || 0) * 100),
    0
  );
  const totalCreditCents = jeForm.lines.reduce(
    (s, l) => s + Math.round((Number.parseFloat(l.creditStr) || 0) * 100),
    0
  );
  const isBalanced = totalDebitCents > 0 && totalDebitCents === totalCreditCents;

  const handleSaveJe = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const fxRateMicros = Math.round((Number.parseFloat(jeForm.fxRateStr) || 33) * 1_000_000);
      await mutate((db) =>
        postManualJournalEntry(db, {
          entryDate: jeForm.entryDate,
          memo: jeForm.memo,
          fxRateMicros,
          lines: jeForm.lines.map((l) => ({
            accountId: l.accountId,
            debitUsdCents: Math.round((Number.parseFloat(l.debitStr) || 0) * 100),
            creditUsdCents: Math.round((Number.parseFloat(l.creditStr) || 0) * 100),
            lineMemo: l.lineMemo,
          })),
        })
      );
      setShowJeModal(false);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to post journal entry');
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await mutate((db) => createAccount(db, accForm));
      setAccForm({ code: '', name: '', type: 'EXPENSE', currencyCode: 'MULTI' });
      setShowAccModal(false);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Could not create account (code must be unique)');
    }
  };

  const handleToggleReconciled = async (entryId: string) => {
    await mutate((db) => toggleJournalReconciled(db, entryId));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-900">
            Accounting &amp; General Ledger
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Immutable double-entry journal postings, bank reconciliation, and Chart of Accounts
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setErr(null);
              setShowAccModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Account
          </button>
          <button
            type="button"
            onClick={openJeModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Manual Journal Entry
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              subTab === 'ledger' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            General Ledger ({journalEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('coa')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              subTab === 'coa' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Chart of Accounts ({accounts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('reconcile')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              subTab === 'reconcile' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Bank Reconciliation ({data.bankTransactions.filter((t) => t.status === 'UNMATCHED').length})
          </button>
        </div>

        {subTab === 'ledger' && (
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
          >
            <option value="ALL">All Sources</option>
            <option value="INVOICE">Invoices</option>
            <option value="RECEIPT">Receipts</option>
            <option value="EXPENSE">Expenses</option>
            <option value="INVENTORY_RESTOCK">Inventory Restocks</option>
            <option value="MANUAL">Manual Journals</option>
            <option value="REVERSAL">Reversals</option>
          </select>
        )}
      </div>

      {/* General Ledger View */}
      {subTab === 'ledger' && (
        <div className="space-y-3">
          {filteredEntries.map((je) => (
            <div
              key={je.id}
              className="bg-white border border-slate-200 rounded-lg overflow-hidden"
            >
              <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3">
                  <span className="font-mono font-semibold text-slate-900">
                    {je.entryNumber}
                  </span>
                  <span className="text-slate-500">{formatShortDate(je.entryDate)}</span>
                  <span className="text-slate-400">·</span>
                  <span className="font-medium text-slate-800">{je.memo}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] text-slate-500 font-mono">
                    {je.sourceType} · 1 USD = {formatFxRate(je.fxRateMicros)} ZiG
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleReconciled(je.id)}
                    className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                      je.reconciled ? 'text-[#16A34A]' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {je.reconciled ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <Circle className="w-3.5 h-3.5" />
                    )}
                    {je.reconciled ? 'Reconciled' : 'Mark Reconciled'}
                  </button>
                </div>
              </div>

              <table className="w-full text-xs">
                <tbody>
                  {je.lines.map((line) => (
                    <tr
                      key={line.id}
                      className="border-b border-slate-100 last:border-none"
                    >
                      <td className="py-2 px-4 w-[35%] text-slate-900">
                        <span className="font-mono text-slate-500 mr-2">
                          {line.accountCode}
                        </span>
                        {line.accountName}
                      </td>
                      <td className="py-2 px-4 text-slate-500">{line.lineMemo}</td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums w-[15%] text-slate-900">
                        {line.debitUsdCents > 0 ? formatUsd(line.debitUsdCents) : ''}
                      </td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums w-[15%] text-slate-900">
                        {line.creditUsdCents > 0 ? formatUsd(line.creditUsdCents) : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {/* Chart of Accounts View */}
      {subTab === 'coa' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4 text-left font-medium">Code</th>
                  <th className="py-2.5 px-4 text-left font-medium">Account Name</th>
                  <th className="py-2.5 px-4 text-left font-medium">Type</th>
                  <th className="py-2.5 px-4 text-left font-medium">Normal</th>
                  <th className="py-2.5 px-4 text-right font-medium">Balance (USD)</th>
                  <th className="py-2.5 px-4 text-right font-medium">Balance (ZiG)</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => (
                  <tr
                    key={acc.id}
                    className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                  >
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-700">
                      {acc.code}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{acc.name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{acc.type}</td>
                    <td className="py-2.5 px-4 text-slate-500">{acc.normalBalance}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatUsd(acc.balanceUsdCents)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      {formatZig(acc.balanceZigCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bank Reconciliation View */}
      {subTab === 'reconcile' && <BankReconciliationPanel />}

      {/* Manual Journal Entry Modal */}
      {showJeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Post Manual Journal Entry
              </h3>
              <button
                type="button"
                onClick={() => setShowJeModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveJe} className="p-5 space-y-4 text-xs">
              {err && (
                <div className="p-2.5 text-red-700 bg-red-50 border border-red-200 rounded-md">
                  {err}
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={jeForm.entryDate}
                    onChange={(e) => setJeForm({ ...jeForm, entryDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">1 USD = ZiG</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={jeForm.fxRateStr}
                    onChange={(e) => setJeForm({ ...jeForm, fxRateStr: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Memo</label>
                  <input
                    required
                    value={jeForm.memo}
                    onChange={(e) => setJeForm({ ...jeForm, memo: e.target.value })}
                    placeholder="Owner injection or adjustment"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="space-y-2">
                {jeForm.lines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_100px_100px_32px] gap-2 items-center">
                    <select
                      value={line.accountId}
                      onChange={(e) =>
                        setJeForm((prev) => ({
                          ...prev,
                          lines: prev.lines.map((l, i) =>
                            i === idx ? { ...l, accountId: e.target.value } : l
                          ),
                        }))
                      }
                      className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} · {a.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Debit"
                      value={line.debitStr}
                      onChange={(e) =>
                        setJeForm((prev) => ({
                          ...prev,
                          lines: prev.lines.map((l, i) =>
                            i === idx ? { ...l, debitStr: e.target.value } : l
                          ),
                        }))
                      }
                      className="px-2 py-1.5 border border-slate-300 rounded-md font-mono tabular-nums text-right"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Credit"
                      value={line.creditStr}
                      onChange={(e) =>
                        setJeForm((prev) => ({
                          ...prev,
                          lines: prev.lines.map((l, i) =>
                            i === idx ? { ...l, creditStr: e.target.value } : l
                          ),
                        }))
                      }
                      className="px-2 py-1.5 border border-slate-300 rounded-md font-mono tabular-nums text-right"
                    />
                    <button
                      type="button"
                      disabled={jeForm.lines.length <= 2}
                      onClick={() =>
                        setJeForm((prev) => ({
                          ...prev,
                          lines: prev.lines.filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setJeForm((prev) => ({
                      ...prev,
                      lines: [
                        ...prev.lines,
                        {
                          accountId: accounts[0]?.id ?? 'acc_cash_usd',
                          debitStr: '0.00',
                          creditStr: '0.00',
                          lineMemo: '',
                        },
                      ],
                    }))
                  }
                  className="text-xs font-medium text-[#436B1E] hover:underline"
                >
                  + Add Line
                </button>
                <div className="font-mono tabular-nums text-xs">
                  Debits: {formatUsd(totalDebitCents)} · Credits: {formatUsd(totalCreditCents)}{' '}
                  <span className={isBalanced ? 'text-[#16A34A] font-semibold' : 'text-red-600 font-semibold'}>
                    ({isBalanced ? 'Balanced' : 'Out of Balance'})
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowJeModal(false)}
                  className="px-3.5 py-2 bg-slate-100 text-slate-700 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!isBalanced}
                  className="px-4 py-2 bg-[#436B1E] text-white font-medium rounded-md disabled:opacity-40"
                >
                  Post Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Account Modal */}
      {showAccModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 shadow-xl">
            <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">
              Add Ledger Account
            </h3>
            <form onSubmit={handleSaveAccount} className="space-y-3 text-xs">
              {err && (
                <div className="p-2 text-red-700 bg-red-50 border border-red-200 rounded">
                  {err}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Code</label>
                  <input
                    required
                    value={accForm.code}
                    onChange={(e) => setAccForm({ ...accForm, code: e.target.value })}
                    placeholder="6400"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Type</label>
                  <select
                    value={accForm.type}
                    onChange={(e) =>
                      setAccForm({ ...accForm, type: e.target.value as AccountType })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="ASSET">Asset</option>
                    <option value="LIABILITY">Liability</option>
                    <option value="EQUITY">Equity</option>
                    <option value="INCOME">Income</option>
                    <option value="EXPENSE">Expense</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Account Name</label>
                <input
                  required
                  value={accForm.name}
                  onChange={(e) => setAccForm({ ...accForm, name: e.target.value })}
                  placeholder="Marketing & Bitrix24 Hosting"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAccModal(false)}
                  className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#436B1E] text-white font-medium rounded-md"
                >
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
