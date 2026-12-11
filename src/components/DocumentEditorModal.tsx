import React, { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { DocumentPaper } from './DocumentPaper.tsx';
import { saveCustomer, saveEstimate, saveInvoice } from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import type { DocumentLine, Estimate, Invoice } from '../types/accounting.ts';
import {
  addDaysIso,
  formatLongDate,
  formatUsd,
  formatZig,
  newId,
  padDocNumber,
  todayIso,
  usdCentsToZigCents,
} from '../utils/currency.ts';

interface DraftLine {
  key: string;
  itemId: string | null;
  description: string;
  quantity: number;
  unitPriceUsdStr: string;
}

interface DocumentEditorModalProps {
  mode: 'INVOICE' | 'ESTIMATE';
  editingInvoice?: Invoice | null;
  editingEstimate?: Estimate | null;
  onClose: () => void;
  onSaved: (id: string) => void;
}

export function DocumentEditorModal({
  mode,
  editingInvoice,
  editingEstimate,
  onClose,
  onSaved,
}: DocumentEditorModalProps) {
  const { data, mutate } = useBooks();
  const settings = data?.settings;
  const customers = data?.customers ?? [];
  const items = data?.items ?? [];
  const defaultFxRateMicros = settings?.defaultFxRateMicros ?? 33_000_000;
  const initialDoc = mode === 'INVOICE' ? editingInvoice : editingEstimate;

  const [customerId, setCustomerId] = useState<string>(
    initialDoc?.customerId ?? customers[0]?.id ?? ''
  );
  const [issueDate, setIssueDate] = useState<string>(
    initialDoc?.issueDate ?? todayIso()
  );
  const [secondaryDate, setSecondaryDate] = useState<string>(
    mode === 'INVOICE'
      ? (editingInvoice?.dueDate ?? todayIso())
      : (editingEstimate?.validUntil ?? addDaysIso(todayIso(), 14))
  );
  const [fxRateStr, setFxRateStr] = useState<string>(
    String((initialDoc?.fxRateMicros ?? defaultFxRateMicros) / 1_000_000)
  );
  const [notes, setNotes] = useState<string>(initialDoc?.notes ?? '');
  const [lines, setLines] = useState<DraftLine[]>(() => {
    if (initialDoc && initialDoc.lines.length > 0) {
      return initialDoc.lines.map((l) => ({
        key: l.id,
        itemId: l.itemId,
        description: l.description,
        quantity: l.quantity,
        unitPriceUsdStr: (l.unitPriceUsdCents / 100).toFixed(2),
      }));
    }
    const first = items[0];
    return [
      {
        key: newId('line'),
        itemId: first?.id ?? null,
        description: first?.name ?? '',
        quantity: 1,
        unitPriceUsdStr: first ? (first.unitPriceUsdCents / 100).toFixed(2) : '0.00',
      },
    ];
  });

  // Quick inline add customer
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustEmail, setNewCustEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const fxRateMicros = useMemo(() => {
    const parsed = Number.parseFloat(fxRateStr);
    return Number.isFinite(parsed) && parsed > 0
      ? Math.round(parsed * 1_000_000)
      : defaultFxRateMicros;
  }, [fxRateStr, defaultFxRateMicros]);

  const previewLines: DocumentLine[] = useMemo(() => {
    return lines.map((l, idx) => {
      const unitUsd = Math.max(0, Math.round((Number.parseFloat(l.unitPriceUsdStr) || 0) * 100));
      const unitZig = usdCentsToZigCents(unitUsd, fxRateMicros);
      const qty = Math.max(0.01, Number(l.quantity) || 1);
      return {
        id: l.key,
        itemId: l.itemId,
        description: l.description || 'Line Item',
        quantity: qty,
        unitPriceUsdCents: unitUsd,
        unitPriceZigCents: unitZig,
        amountUsdCents: Math.round(qty * unitUsd),
        amountZigCents: Math.round(qty * unitZig),
        sortOrder: idx,
      };
    });
  }, [lines, fxRateMicros]);

  if (!data || !settings) return null;

  const totalUsdCents = previewLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const totalZigCents = previewLines.reduce((s, l) => s + l.amountZigCents, 0);

  const selectedCustomer = customers.find((c) => c.id === customerId);
  const docNumPreview =
    mode === 'INVOICE'
      ? (editingInvoice?.invoiceNumber ?? padDocNumber(settings.nextInvoiceNum))
      : (editingEstimate?.estimateNumber ?? padDocNumber(settings.nextEstimateNum));

  const handleSelectCatalogItem = (lineKey: string, itemId: string) => {
    const found = items.find((i) => i.id === itemId);
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== lineKey) return l;
        if (!found) return { ...l, itemId: null };
        return {
          ...l,
          itemId: found.id,
          description: found.name,
          unitPriceUsdStr: (found.unitPriceUsdCents / 100).toFixed(2),
        };
      })
    );
  };

  const handleAddLine = () => {
    setLines((prev) => [
      ...prev,
      {
        key: newId('line'),
        itemId: null,
        description: '',
        quantity: 1,
        unitPriceUsdStr: '0.00',
      },
    ]);
  };

  const handleRemoveLine = (key: string) => {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const handleCreateQuickCustomer = async () => {
    if (!newCustName.trim()) return;
    try {
      const id = await mutate((db) =>
        saveCustomer(db, {
          name: newCustName.trim().toUpperCase(),
          email: newCustEmail.trim(),
          phone: '',
          address: '',
          notes: '',
        })
      );
      setCustomerId(id);
      setNewCustName('');
      setNewCustEmail('');
      setAddingCustomer(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not add customer');
    }
  };

  const handleSubmit = async (postImmediately: boolean) => {
    setErr(null);
    if (!customerId) {
      setErr('Please select a customer.');
      return;
    }
    if (previewLines.some((l) => !l.description.trim())) {
      setErr('Every line item needs a description.');
      return;
    }

    setSaving(true);
    try {
      const id = await mutate((db) => {
        if (mode === 'INVOICE') {
          return saveInvoice(db, {
            id: editingInvoice?.id,
            customerId,
            issueDate,
            dueDate: secondaryDate,
            fxRateMicros,
            postImmediately,
            notes,
            lines: previewLines.map((l) => ({
              itemId: l.itemId,
              description: l.description,
              quantity: l.quantity,
              unitPriceUsdCents: l.unitPriceUsdCents,
            })),
          });
        } else {
          return saveEstimate(db, {
            id: editingEstimate?.id,
            customerId,
            issueDate,
            validUntil: secondaryDate,
            fxRateMicros,
            status: postImmediately ? 'SENT' : 'DRAFT',
            notes,
            lines: previewLines.map((l) => ({
              itemId: l.itemId,
              description: l.description,
              quantity: l.quantity,
              unitPriceUsdCents: l.unitPriceUsdCents,
            })),
          });
        }
      });
      onSaved(id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save document');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-stretch justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-[1380px] flex flex-col overflow-hidden shadow-xl">
        {/* Top Modal Header */}
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
              {initialDoc
                ? `Edit ${mode === 'INVOICE' ? 'Invoice' : 'Estimate'} #${docNumPreview}`
                : `New ${mode === 'INVOICE' ? 'Invoice' : 'Estimate'} #${docNumPreview}`}
            </h2>
            <span className="text-xs text-slate-500">
              Live A4 replica preview synced as you type
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSubmit(false)}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSubmit(true)}
              className="px-4 py-1.5 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {mode === 'INVOICE' ? 'Save & Post to Ledger' : 'Save & Send Estimate'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close editor"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Split Editor + Live A4 Preview */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[490px_1fr] overflow-hidden">
          {/* Left Form Pane */}
          <div className="border-r border-slate-200 overflow-y-auto p-5 space-y-5 bg-white">
            {err && (
              <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
                {err}
              </div>
            )}

            {/* Customer */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700">Customer</label>
                <button
                  type="button"
                  onClick={() => setAddingCustomer((v) => !v)}
                  className="text-xs font-medium text-[#436B1E] hover:underline"
                >
                  {addingCustomer ? 'Cancel' : '+ New Customer'}
                </button>
              </div>
              {addingCustomer ? (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2">
                  <input
                    type="text"
                    placeholder="Customer or school name"
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  />
                  <input
                    type="email"
                    placeholder="Billing email address"
                    value={newCustEmail}
                    onChange={(e) => setNewCustEmail(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  />
                  <button
                    type="button"
                    onClick={handleCreateQuickCustomer}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-[#436B1E] rounded-md"
                  >
                    Add Customer
                  </button>
                </div>
              ) : (
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#436B1E]/25"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.email ? `(${c.email})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Dates & FX */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {mode === 'INVOICE' ? 'Invoice Date' : 'Estimate Date'}
                </label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {mode === 'INVOICE' ? 'Payment Due' : 'Valid Until'}
                </label>
                <input
                  type="date"
                  value={secondaryDate}
                  onChange={(e) => setSecondaryDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  1 USD = ZiG
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={fxRateStr}
                  onChange={(e) => setFxRateStr(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md font-mono tabular-nums"
                />
              </div>
            </div>

            {/* Line Items */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-slate-700">Line Items</span>
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#436B1E] hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Line
                </button>
              </div>

              <div className="space-y-2.5">
                {lines.map((line) => {
                  const matchedItem = items.find((i) => i.id === line.itemId);
                  const lowStock =
                    mode === 'INVOICE' &&
                    matchedItem?.itemType === 'PRODUCT' &&
                    line.quantity > matchedItem.stockQty;

                  return (
                    <div
                      key={line.key}
                      className="p-3 border border-slate-200 rounded-lg bg-slate-50/70 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <select
                          value={line.itemId ?? ''}
                          onChange={(e) => handleSelectCatalogItem(line.key, e.target.value)}
                          className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                        >
                          <option value="">Custom item / service...</option>
                          {items.map((it) => (
                            <option key={it.id} value={it.id}>
                              [{it.sku}] {it.name} — {formatUsd(it.unitPriceUsdCents)}
                              {it.itemType === 'PRODUCT' ? ` (${it.stockQty} in stock)` : ''}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(line.key)}
                          disabled={lines.length <= 1}
                          aria-label="Remove line"
                          className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <textarea
                        rows={2}
                        value={line.description}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((l) =>
                              l.key === line.key ? { ...l, description: e.target.value } : l
                            )
                          )
                        }
                        placeholder="Item description (supports line breaks e.g. CLASSROOM 21)"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white resize-y"
                      />

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-0.5">
                            Quantity
                          </label>
                          <input
                            type="number"
                            min="0.01"
                            step="1"
                            value={line.quantity}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l) =>
                                  l.key === line.key
                                    ? { ...l, quantity: Number(e.target.value) || 1 }
                                    : l
                                )
                              )
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white font-mono tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-0.5">
                            Unit Price (USD)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.unitPriceUsdStr}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l) =>
                                  l.key === line.key
                                    ? { ...l, unitPriceUsdStr: e.target.value }
                                    : l
                                )
                              )
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white font-mono tabular-nums"
                          />
                        </div>
                      </div>

                      {lowStock && (
                        <p className="text-[11px] text-amber-700 font-medium">
                          Note: Requested {line.quantity} exceeds current stock ({matchedItem.stockQty}).
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Additional Notes */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Custom Notes (optional — banking details always appear below)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Delivery & installation included..."
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              />
            </div>

            {/* Totals Summary */}
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Total (USD)</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {formatUsd(totalUsdCents)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Total (ZIG)</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {formatZig(totalZigCents)}
                </span>
              </div>
            </div>
          </div>

          {/* Right Live A4 Preview Pane */}
          <div className="bg-slate-100 overflow-y-auto p-6">
            <DocumentPaper
              kind={mode}
              settings={settings}
              documentNumber={docNumPreview}
              customerName={selectedCustomer?.name ?? 'SELECT CUSTOMER'}
              customerEmail={selectedCustomer?.email ?? ''}
              issueDate={issueDate}
              secondaryDateLabel={mode === 'INVOICE' ? 'Payment Due:' : 'Valid Until:'}
              secondaryDateValue={formatLongDate(secondaryDate)}
              fxRateMicros={fxRateMicros}
              lines={previewLines}
              totalUsdCents={totalUsdCents}
              totalZigCents={totalZigCents}
              customNotes={notes}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
