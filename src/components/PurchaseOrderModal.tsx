import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { savePurchaseOrder } from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import type { Item, PurchaseOrder } from '../types/accounting.ts';
import { formatUsd, formatZig, todayIso, usdCentsToZigCents } from '../utils/currency.ts';

interface PurchaseOrderModalProps {
  editing: PurchaseOrder | null;
  prefillItem?: Item | null;
  onClose: () => void;
  onSaved: (poId: string) => void;
}

interface PoLineDraft {
  itemId: string;
  description: string;
  quantity: string;
  unitCostStr: string;
}

export function PurchaseOrderModal({
  editing,
  prefillItem,
  onClose,
  onSaved,
}: PurchaseOrderModalProps) {
  const { data, mutate } = useBooks();
  const vendors = data?.vendors ?? [];
  const items = data?.items ?? [];
  const defaultFx = data?.settings.defaultFxRateMicros ?? 33_000_000;

  const [vendorId, setVendorId] = useState(editing?.vendorId ?? vendors[0]?.id ?? '');
  const [orderDate, setOrderDate] = useState(editing?.orderDate ?? todayIso());
  const [expectedDate, setExpectedDate] = useState(() => {
    if (editing?.expectedDate) return editing.expectedDate;
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [status, setStatus] = useState<'DRAFT' | 'SENT'>(
    editing?.status === 'DRAFT' ? 'DRAFT' : 'SENT'
  );
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [lines, setLines] = useState<PoLineDraft[]>(() => {
    if (editing && editing.lines.length > 0) {
      return editing.lines.map((l) => ({
        itemId: l.itemId ?? '',
        description: l.description,
        quantity: String(l.quantity),
        unitCostStr: (l.unitCostUsdCents / 100).toFixed(2),
      }));
    }
    if (prefillItem) {
      const orderQty = Math.max(5, Math.ceil((prefillItem.reorderLevel || 5) * 2 - prefillItem.stockQty));
      return [
        {
          itemId: prefillItem.id,
          description: `${prefillItem.name} (${prefillItem.sku})`,
          quantity: String(orderQty),
          unitCostStr: (prefillItem.unitCostUsdCents / 100).toFixed(2),
        },
      ];
    }
    const firstProd = items.find((i) => i.itemType === 'PRODUCT');
    return [
      {
        itemId: firstProd?.id ?? '',
        description: firstProd ? `${firstProd.name} (${firstProd.sku})` : '',
        quantity: '5',
        unitCostStr: firstProd ? (firstProd.unitCostUsdCents / 100).toFixed(2) : '0.00',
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
          description: `${found.name} (${found.sku})`,
          unitCostStr: (found.unitCostUsdCents / 100).toFixed(2),
        };
      })
    );
  };

  const totalUsdCents = lines.reduce((sum, l) => {
    const q = Number.parseFloat(l.quantity) || 0;
    const c = Math.round((Number.parseFloat(l.unitCostStr) || 0) * 100);
    return sum + Math.round(q * c);
  }, 0);
  const totalZigCents = usdCentsToZigCents(totalUsdCents, defaultFx);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!vendorId) {
      setErr('Add or select a supplier/vendor first.');
      return;
    }
    const parsedLines = lines
      .map((l) => ({
        itemId: l.itemId || null,
        description: l.description.trim(),
        quantity: Number.parseFloat(l.quantity) || 0,
        unitCostUsdCents: Math.round((Number.parseFloat(l.unitCostStr) || 0) * 100),
      }))
      .filter((l) => l.description && l.quantity > 0);

    if (parsedLines.length === 0) {
      setErr('Add at least one valid line item.');
      return;
    }

    try {
      const id = await mutate((db) =>
        savePurchaseOrder(db, {
          id: editing?.id,
          vendorId,
          orderDate,
          expectedDate,
          status,
          fxRateMicros: defaultFx,
          notes,
          lines: parsedLines,
        })
      );
      onSaved(id);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to save purchase order.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            {editing ? `Edit Purchase Order ${editing.poNumber}` : 'New Purchase Order'}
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

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Supplier / Vendor</label>
              <select
                required
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
              >
                {vendors.length === 0 && <option value="">No vendors yet</option>}
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Order Date</label>
              <input
                type="date"
                required
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Expected Delivery</label>
              <input
                type="date"
                required
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-medium text-slate-700">Order Lines (USD Cost)</label>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { itemId: '', description: '', quantity: '1', unitCostStr: '0.00' },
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
                  className="grid grid-cols-[150px_1fr_70px_90px_28px] gap-2 items-center"
                >
                  <select
                    value={line.itemId}
                    onChange={(e) => handleSelectItem(idx, e.target.value)}
                    className="px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Custom / Non-stock</option>
                    {items
                      .filter((it) => it.itemType === 'PRODUCT')
                      .map((it) => (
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
                    placeholder="Item or supply description"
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
                    value={line.unitCostStr}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) =>
                          i === idx ? { ...l, unitCostStr: e.target.value } : l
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

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <label className="font-medium text-slate-700">PO Status:</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'DRAFT' | 'SENT')}
                className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
              >
                <option value="SENT">Issued / Sent to Vendor</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>
            <div className="font-mono tabular-nums text-right">
              <div className="font-semibold text-slate-900">
                PO Total: {formatUsd(totalUsdCents)}
              </div>
              <div className="text-[11px] text-slate-500">{formatZig(totalZigCents)}</div>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Delivery / Supplier Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Deliver to 8 Albany Rd, Tegela, Bulawayo"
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
              Save Purchase Order
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
