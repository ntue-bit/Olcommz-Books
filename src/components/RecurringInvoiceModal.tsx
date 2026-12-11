import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { saveRecurringInvoice } from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import type { RecurringFrequency, RecurringInvoice } from '../types/accounting.ts';
import { formatUsd, formatZig, todayIso, usdCentsToZigCents } from '../utils/currency.ts';

interface RecurringInvoiceModalProps {
  editing: RecurringInvoice | null;
  onClose: () => void;
  onSaved: () => void;
}

interface LineDraft {
  itemId: string;
  description: string;
  quantity: string;
  unitPriceStr: string;
}

export function RecurringInvoiceModal({ editing, onClose, onSaved }: RecurringInvoiceModalProps) {
  const { data, mutate } = useBooks();
  const customers = data?.customers ?? [];
  const items = data?.items ?? [];
  const defaultFx = data?.settings.defaultFxRateMicros ?? 33_000_000;

  const [title, setTitle] = useState(editing?.title ?? '');
  const [customerId, setCustomerId] = useState(
    editing?.customerId ?? customers[0]?.id ?? ''
  );
  const [frequency, setFrequency] = useState<RecurringFrequency>(
    editing?.frequency ?? 'MONTHLY'
  );
  const [startDate, setStartDate] = useState(editing?.startDate ?? todayIso());
  const [nextRunDate, setNextRunDate] = useState(editing?.nextRunDate ?? todayIso());
  const [paymentTermsDays, setPaymentTermsDays] = useState(
    String(editing?.paymentTermsDays ?? 14)
  );
  const [autoPost, setAutoPost] = useState(editing?.autoPost ?? true);
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [lines, setLines] = useState<LineDraft[]>(() => {
    if (editing && editing.lines.length > 0) {
      return editing.lines.map((l) => ({
        itemId: l.itemId ?? '',
        description: l.description,
        quantity: String(l.quantity),
        unitPriceStr: (l.unitPriceUsdCents / 100).toFixed(2),
      }));
    }
    return [
      {
        itemId: '',
        description: 'Monthly PBX & VoIP Support Retainer',
        quantity: '1',
        unitPriceStr: '85.00',
      },
    ];
  });
  const [err, setErr] = useState<string | null>(null);

  const handleSelectItem = (idx: number, itemId: string) => {
    const found = items.find((i) => i.id === itemId);
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        if (!found) return { ...l, itemId: '' };
        return {
          ...l,
          itemId: found.id,
          description: found.description ? `${found.name} — ${found.description}` : found.name,
          unitPriceStr: (found.unitPriceUsdCents / 100).toFixed(2),
        };
      })
    );
  };

  const totalUsdCents = lines.reduce((sum, l) => {
    const q = Number.parseFloat(l.quantity) || 0;
    const p = Math.round((Number.parseFloat(l.unitPriceStr) || 0) * 100);
    return sum + Math.round(q * p);
  }, 0);
  const totalZigCents = usdCentsToZigCents(totalUsdCents, defaultFx);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!customerId) {
      setErr('Select a customer.');
      return;
    }
    const parsedLines = lines
      .map((l) => ({
        itemId: l.itemId || null,
        description: l.description.trim(),
        quantity: Number.parseFloat(l.quantity) || 0,
        unitPriceUsdCents: Math.round((Number.parseFloat(l.unitPriceStr) || 0) * 100),
      }))
      .filter((l) => l.description && l.quantity > 0);

    if (parsedLines.length === 0) {
      setErr('Add at least one valid line item.');
      return;
    }

    try {
      await mutate((db) =>
        saveRecurringInvoice(db, {
          id: editing?.id,
          title,
          customerId,
          frequency,
          startDate,
          nextRunDate,
          paymentTermsDays: Math.max(0, Number.parseInt(paymentTermsDays, 10) || 14),
          autoPost,
          active: editing?.active ?? true,
          fxRateMicros: defaultFx,
          notes,
          lines: parsedLines,
        })
      );
      onSaved();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Could not save recurring schedule.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            {editing ? 'Edit Recurring Maintenance Schedule' : 'New Recurring Invoice / Contract'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs overflow-y-auto">
          {err && (
            <div className="p-2.5 text-red-700 bg-red-50 border border-red-200 rounded-md">
              {err}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Contract / Schedule Title
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Monthly PBX SLA Support"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Customer</label>
              <select
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Frequency</label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
              >
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="ANNUALLY">Annually</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Start Date</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (!editing) setNextRunDate(e.target.value);
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Next Run Date</label>
              <input
                type="date"
                required
                value={nextRunDate}
                onChange={(e) => setNextRunDate(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Due Terms (Days)</label>
              <input
                type="number"
                min="0"
                max="120"
                value={paymentTermsDays}
                onChange={(e) => setPaymentTermsDays(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
              />
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-medium text-slate-700">Recurring Line Items (USD)</label>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { itemId: '', description: '', quantity: '1', unitPriceStr: '0.00' },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-[#436B1E] hover:underline"
              >
                <Plus className="w-3 h-3" />
                Add Line
              </button>
            </div>
            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-[140px_1fr_70px_90px_28px] gap-2 items-center"
                >
                  <select
                    value={line.itemId}
                    onChange={(e) => handleSelectItem(idx, e.target.value)}
                    className="px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Custom item...</option>
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.sku} · {it.name}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    value={line.description}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) =>
                          i === idx ? { ...l, description: e.target.value } : l
                        )
                      )
                    }
                    placeholder="Service / contract description"
                    className="px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={line.quantity}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, quantity: e.target.value } : l))
                      )
                    }
                    className="px-2 py-1.5 border border-slate-300 rounded-md text-right font-mono tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={line.unitPriceStr}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) =>
                          i === idx ? { ...l, unitPriceStr: e.target.value } : l
                        )
                      )
                    }
                    className="px-2 py-1.5 border border-slate-300 rounded-md text-right font-mono tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={lines.length <= 1}
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={autoPost}
                onChange={(e) => setAutoPost(e.target.checked)}
              />
              <span>Auto-post generated invoices straight to General Ledger (AR &amp; Revenue)</span>
            </label>
            <div className="font-mono tabular-nums text-right">
              <div className="font-semibold text-slate-900">
                Cycle Total: {formatUsd(totalUsdCents)}
              </div>
              <div className="text-[11px] text-slate-500">{formatZig(totalZigCents)}</div>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Notes (Optional)</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contract SLA reference or coverage hours"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 bg-slate-100 text-slate-700 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-[#436B1E] text-white font-medium rounded-md"
            >
              Save Schedule
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
