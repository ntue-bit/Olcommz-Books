import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calendar, Database, RotateCcw, Trash2, X } from 'lucide-react';
import { previewResetCounts, resetWorkspaceData } from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import type { ResetElements, ResetMode, ResetResult } from '../types/accounting.ts';
import { addDaysIso, todayIso } from '../utils/currency.ts';

interface ResetWorkspaceModalProps {
  open: boolean;
  onClose: () => void;
  onCompleted: (summary: string) => void;
}

const DEFAULT_ELEMENTS: ResetElements = {
  invoices: true,
  estimates: true,
  receipts: true,
  expenses: true,
  inventory: false,
  customers: false,
  vendors: false,
  journalEntries: false,
  documentNumbers: false,
  settings: false,
};

const ALL_ELEMENTS: ResetElements = {
  invoices: true,
  estimates: true,
  receipts: true,
  expenses: true,
  inventory: true,
  customers: true,
  vendors: true,
  journalEntries: true,
  documentNumbers: true,
  settings: false,
};

const NONE_ELEMENTS: ResetElements = {
  invoices: false,
  estimates: false,
  receipts: false,
  expenses: false,
  inventory: false,
  customers: false,
  vendors: false,
  journalEntries: false,
  documentNumbers: false,
  settings: false,
};

export function ResetWorkspaceModal({
  open,
  onClose,
  onCompleted,
}: ResetWorkspaceModalProps) {
  const { db, mutate, resetDemoWorkspace } = useBooks();
  const today = todayIso();
  const monthStart = `${today.slice(0, 7)}-01`;

  const [mode, setMode] = useState<ResetMode>('COMPLETE_BLANK');
  const [startDate, setStartDate] = useState<string>(monthStart);
  const [endDate, setEndDate] = useState<string>(today);
  const [elements, setElements] = useState<ResetElements>(ALL_ELEMENTS);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const counts = useMemo(() => {
    if (!db || mode === 'REFERENCE_DEMO') return null;
    return previewResetCounts(db, mode, startDate, endDate);
  }, [db, mode, startDate, endDate]);

  if (!open) return null;

  const dateInvalid =
    mode === 'CUSTOM_DATE' &&
    ((!startDate && !endDate) || (Boolean(startDate) && Boolean(endDate) && startDate > endDate));

  const anyElementSelected =
    mode === 'REFERENCE_DEMO' ||
    Object.entries(elements).some(([k, v]) => {
      if (k === 'settings' && mode !== 'COMPLETE_BLANK') return false;
      return Boolean(v);
    });

  const handleModeChange = (nextMode: ResetMode) => {
    setError(null);
    setMode(nextMode);
    if (nextMode === 'COMPLETE_BLANK') {
      setElements(ALL_ELEMENTS);
    } else if (nextMode === 'CUSTOM_DATE') {
      setElements(DEFAULT_ELEMENTS);
    }
  };

  const toggleElement = (key: keyof ResetElements) => {
    setError(null);
    setElements((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      // Deleting customers requires deleting their dependent invoices, estimates, and receipts
      if (key === 'customers' && next.customers) {
        next.invoices = true;
        next.estimates = true;
        next.receipts = true;
      }
      if (
        (key === 'invoices' || key === 'estimates' || key === 'receipts') &&
        !next[key] &&
        next.customers
      ) {
        next.customers = false;
      }
      return next;
    });
  };

  const formatResetSummary = (res: ResetResult): string => {
    const parts: string[] = [];
    if (res.deleted.invoices > 0) parts.push(`${res.deleted.invoices} invoice(s)`);
    if (res.deleted.estimates > 0) parts.push(`${res.deleted.estimates} estimate(s)`);
    if (res.deleted.receipts > 0) parts.push(`${res.deleted.receipts} receipt(s)`);
    if (res.deleted.expenses > 0) parts.push(`${res.deleted.expenses} expense(s)`);
    if (res.deleted.inventory > 0) {
      parts.push(
        res.mode === 'COMPLETE_BLANK'
          ? `${res.deleted.inventory} catalog item(s)`
          : `${res.deleted.inventory} stock movement(s)`
      );
    }
    if (res.deleted.customers > 0) parts.push(`${res.deleted.customers} customer(s)`);
    if (res.deleted.vendors > 0) parts.push(`${res.deleted.vendors} vendor(s)`);
    if (res.deleted.journalEntries > 0) parts.push(`${res.deleted.journalEntries} journal entry(s)`);

    const prefix =
      res.mode === 'CUSTOM_DATE'
        ? `Custom date reset (${startDate || 'beginning'} to ${endDate || 'latest'})`
        : 'Complete database reset';

    if (parts.length === 0) {
      return `${prefix} completed (numbering/settings updated, 0 records removed).`;
    }
    return `${prefix} removed ${parts.join(', ')}.`;
  };

  const handleConfirm = async () => {
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'REFERENCE_DEMO') {
        await resetDemoWorkspace();
        onCompleted('Workspace restored to the Olcommz #0644 reference dataset.');
        onClose();
        return;
      }

      const result = await mutate((database) =>
        resetWorkspaceData(database, {
          mode,
          startDate: mode === 'CUSTOM_DATE' ? startDate : undefined,
          endDate: mode === 'CUSTOM_DATE' ? endDate : undefined,
          elements,
        })
      );
      onCompleted(formatResetSummary(result));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset database.');
    } finally {
      setSubmitting(false);
    }
  };

  const elementRows: Array<{
    key: keyof ResetElements;
    label: string;
    hint: string;
    count?: number;
  }> = [
    {
      key: 'invoices',
      label: 'Invoices',
      hint:
        mode === 'CUSTOM_DATE'
          ? 'Invoices dated in range (auto-reverses their GL entries & returns stock)'
          : 'All invoices, sale movements & linked receipts',
      count: counts?.invoices,
    },
    {
      key: 'estimates',
      label: 'Estimates / Quotations',
      hint: 'Quotes matching selection (unlinks any converted invoices)',
      count: counts?.estimates,
    },
    {
      key: 'receipts',
      label: 'Payment Receipts',
      hint: 'Receipts matching selection (updates remaining invoice due balances)',
      count: counts?.receipts,
    },
    {
      key: 'expenses',
      label: 'Expenses & Vendor Bills',
      hint: 'Operating expenses, unpaid bills & bill payments',
      count: counts?.expenses,
    },
    {
      key: 'inventory',
      label: mode === 'COMPLETE_BLANK' ? 'Inventory Catalog & Stock' : 'Stock Restocks & Adjustments',
      hint:
        mode === 'COMPLETE_BLANK'
          ? 'Deletes all products/services & stock movement history'
          : 'Deletes non-invoice stock movements in range & recalculates stock qty',
      count: counts?.inventory,
    },
    {
      key: 'customers',
      label: 'Customers',
      hint: 'Automatically includes their Invoices, Estimates & Receipts',
      count: counts?.customers,
    },
    {
      key: 'vendors',
      label: 'Vendors / Suppliers',
      hint: 'Clears vendor records (preserves existing expenses if unselected)',
      count: counts?.vendors,
    },
    {
      key: 'journalEntries',
      label: 'Opening & Manual Journal Entries',
      hint: 'Opening balances, manual GL entries & standalone reversals',
      count: counts?.journalEntries,
    },
    {
      key: 'documentNumbers',
      label: 'Reset Document Numbering',
      hint: 'Resets next Invoice, Estimate & Receipt numbers above remaining records (or #0001)',
    },
  ];

  if (mode === 'COMPLETE_BLANK') {
    elementRows.push({
      key: 'settings',
      label: 'Company Profile & Banking Settings',
      hint: 'Resets letterhead, banking info & default FX rate back to defaults',
    });
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Reset Workspace Database"
        className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-2xl overflow-hidden my-6"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-red-50 text-red-600 rounded-md">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Reset Database &amp; Selective Cleanup
              </h3>
              <p className="text-[11px] text-slate-500">
                Choose complete reset, custom date range cleanup, or restore reference dataset
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reset dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-xs max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg">
              {error}
            </div>
          )}

          {/* 1. Reset Mode Selection */}
          <div className="space-y-2">
            <label className="block font-semibold text-slate-800">1. Choose Reset Mode</label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => handleModeChange('COMPLETE_BLANK')}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  mode === 'COMPLETE_BLANK'
                    ? 'border-[#436B1E] bg-[#EEF5E7]/60'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Database className="w-3.5 h-3.5 text-[#436B1E]" />
                  Complete Reset
                </div>
                <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                  Clear selected data for a clean blank workspace (starts at #0001).
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleModeChange('CUSTOM_DATE')}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  mode === 'CUSTOM_DATE'
                    ? 'border-[#436B1E] bg-[#EEF5E7]/60'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Calendar className="w-3.5 h-3.5 text-[#436B1E]" />
                  Custom Date Reset
                </div>
                <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                  Delete selected records only within a specific date range.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleModeChange('REFERENCE_DEMO')}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  mode === 'REFERENCE_DEMO'
                    ? 'border-[#436B1E] bg-[#EEF5E7]/60'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
                  Restore #0644 Demo
                </div>
                <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                  Reset the database back to the Olcommz #0644 reference sample.
                </p>
              </button>
            </div>
          </div>

          {/* 2. Custom Date Window */}
          {mode === 'CUSTOM_DATE' && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">2. Custom Date Range</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate(today);
                      setEndDate(today);
                    }}
                    className="px-2 py-1 text-[11px] bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-700"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate(monthStart);
                      setEndDate(today);
                    }}
                    className="px-2 py-1 text-[11px] bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-700"
                  >
                    This Month
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate(addDaysIso(today, -30));
                      setEndDate(today);
                    }}
                    className="px-2 py-1 text-[11px] bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-700"
                  >
                    Last 30 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate('');
                      setEndDate(addDaysIso(today, -1));
                    }}
                    className="px-2 py-1 text-[11px] bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-700"
                  >
                    Before Today
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    From Date (optional for open start)
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    To Date (optional for open end)
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              {dateInvalid && (
                <p className="text-[11px] text-red-600">
                  Please enter a valid date range (From Date must not be after To Date).
                </p>
              )}
            </div>
          )}

          {/* 3. Select Elements to Reset */}
          {mode !== 'REFERENCE_DEMO' ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-semibold text-slate-800">
                  {mode === 'CUSTOM_DATE' ? '3.' : '2.'} Select Elements to Reset
                </label>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      setElements({
                        ...ALL_ELEMENTS,
                        settings: mode === 'COMPLETE_BLANK' ? elements.settings : false,
                      })
                    }
                    className="text-[#436B1E] font-medium hover:underline"
                  >
                    Select All
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => setElements(DEFAULT_ELEMENTS)}
                    className="text-slate-600 font-medium hover:underline"
                  >
                    Transactions Only
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => setElements(NONE_ELEMENTS)}
                    className="text-slate-500 hover:underline"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {elementRows.map((row) => {
                  const checked = elements[row.key];
                  return (
                    <label
                      key={row.key}
                      className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                        checked
                          ? 'border-red-300 bg-red-50/40'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleElement(row.key)}
                        className="mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-900">{row.label}</span>
                          {typeof row.count === 'number' && (
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                              {row.count}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                          {row.hint}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-amber-900">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <div className="text-[11px] leading-relaxed">
                Restoring the #0644 reference demo replaces the entire local database (all invoices,
                estimates, receipts, inventory, contacts, and settings) with the initial Olcommz
                International sample dataset. Export a `.sqlite` backup first if needed.
              </div>
            </div>
          )}

          {/* Accounting Safety Notice */}
          {mode !== 'REFERENCE_DEMO' && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600">
              Your Chart of Accounts remains intact, and all linked double-entry journal lines and
              stock counts are automatically reconciled so your Trial Balance stays balanced.
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">
            This action updates both local IndexedDB and server sync storage.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={submitting || dateInvalid || !anyElementSelected}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-md"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {submitting
                ? 'Resetting...'
                : mode === 'REFERENCE_DEMO'
                  ? 'Restore #0644 Demo'
                  : mode === 'CUSTOM_DATE'
                    ? 'Apply Custom Date Reset'
                    : 'Run Complete Reset'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
