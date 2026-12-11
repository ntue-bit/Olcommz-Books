import React, { useMemo, useState } from 'react';
import { ArrowDownUp, FileSpreadsheet, PackagePlus, Plus, Search, ShoppingCart, X } from 'lucide-react';
import { restockOrAdjustInventory, saveItem } from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import type { Item, ItemType } from '../types/accounting.ts';
import { PurchaseOrderModal } from '../components/PurchaseOrderModal.tsx';
import { CsvBulkImportModal } from '../components/CsvBulkImportModal.tsx';
import { formatShortDate, formatUsd, formatZig, todayIso, usdCentsToZigCents } from '../utils/currency.ts';

interface InventoryViewProps {
  initialSearch?: string;
}

export function InventoryView({ initialSearch }: InventoryViewProps = {}) {
  const { data, mutate } = useBooks();
  const [subTab, setSubTab] = useState<'catalog' | 'movements'>('catalog');
  const [search, setSearch] = useState(initialSearch ?? '');
  const [itemModal, setItemModal] = useState<Item | null | 'NEW'>(null);
  const [stockModalItem, setStockModalItem] = useState<Item | null>(null);
  const [poPrefillItem, setPoPrefillItem] = useState<Item | null>(null);
  const [poFeedback, setPoFeedback] = useState<string | null>(null);
  const [showCsvImport, setShowCsvImport] = useState(false);

  React.useEffect(() => {
    if (initialSearch !== undefined) setSearch(initialSearch);
  }, [initialSearch]);

  const [itemForm, setItemForm] = useState({
    sku: '',
    name: '',
    description: '',
    itemType: 'PRODUCT' as ItemType,
    unitCostStr: '0.00',
    unitPriceStr: '0.00',
    stockQty: 0,
    reorderLevel: 5,
  });

  const [stockForm, setStockForm] = useState({
    mode: 'PURCHASE' as 'PURCHASE' | 'ADJUSTMENT',
    qtyDelta: 10,
    unitCostStr: '0.00',
    paymentAccountId: 'acc_cash_usd',
    date: todayIso(),
    memo: '',
  });

  const [err, setErr] = useState<string | null>(null);

  const items = data?.items ?? [];
  const inventoryMovements = data?.inventoryMovements ?? [];
  const q = search.trim().toLowerCase();

  const filteredItems = useMemo(() => {
    if (!q) return items;
    return items.filter(
      (i) =>
        i.sku.toLowerCase().includes(q) ||
        i.name.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q) ||
        i.itemType.toLowerCase().includes(q)
    );
  }, [items, q]);

  const filteredMovements = useMemo(() => {
    if (!q) return inventoryMovements;
    return inventoryMovements.filter(
      (m) =>
        (m.sku ?? '').toLowerCase().includes(q) ||
        (m.itemName ?? '').toLowerCase().includes(q) ||
        m.movementType.toLowerCase().includes(q) ||
        m.memo.toLowerCase().includes(q)
    );
  }, [inventoryMovements, q]);

  if (!data) return null;
  const { settings } = data;
  const fx = settings.defaultFxRateMicros;

  const totalInventoryValUsd = items
    .filter((i) => i.itemType === 'PRODUCT')
    .reduce((s, i) => s + Math.round(i.stockQty * i.unitCostUsdCents), 0);

  const openItemEditor = (it: Item | 'NEW') => {
    setErr(null);
    if (it === 'NEW') {
      setItemForm({
        sku: '',
        name: '',
        description: '',
        itemType: 'PRODUCT',
        unitCostStr: '0.00',
        unitPriceStr: '0.00',
        stockQty: 0,
        reorderLevel: 5,
      });
    } else {
      setItemForm({
        sku: it.sku,
        name: it.name,
        description: it.description,
        itemType: it.itemType,
        unitCostStr: (it.unitCostUsdCents / 100).toFixed(2),
        unitPriceStr: (it.unitPriceUsdCents / 100).toFixed(2),
        stockQty: it.stockQty,
        reorderLevel: it.reorderLevel,
      });
    }
    setItemModal(it);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await mutate((db) =>
        saveItem(db, {
          id: itemModal && itemModal !== 'NEW' ? itemModal.id : undefined,
          sku: itemForm.sku,
          name: itemForm.name,
          description: itemForm.description,
          itemType: itemForm.itemType,
          unitCostUsdCents: Math.round((Number.parseFloat(itemForm.unitCostStr) || 0) * 100),
          unitPriceUsdCents: Math.round((Number.parseFloat(itemForm.unitPriceStr) || 0) * 100),
          stockQty: Number(itemForm.stockQty) || 0,
          reorderLevel: Number(itemForm.reorderLevel) || 0,
        })
      );
      setItemModal(null);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to save catalog item');
    }
  };

  const openStockModal = (it: Item) => {
    setErr(null);
    setStockForm({
      mode: 'PURCHASE',
      qtyDelta: 10,
      unitCostStr: (it.unitCostUsdCents / 100).toFixed(2),
      paymentAccountId: 'acc_cash_usd',
      date: todayIso(),
      memo: `Restock ${it.name}`,
    });
    setStockModalItem(it);
  };

  const handleSaveStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModalItem) return;
    setErr(null);
    try {
      await mutate((db) =>
        restockOrAdjustInventory(db, {
          itemId: stockModalItem.id,
          mode: stockForm.mode,
          qtyDelta: Number(stockForm.qtyDelta),
          unitCostUsdCents: Math.round((Number.parseFloat(stockForm.unitCostStr) || 0) * 100),
          paymentAccountId: stockForm.paymentAccountId,
          fxRateMicros: fx,
          date: stockForm.date,
          memo: stockForm.memo,
        })
      );
      setStockModalItem(null);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to update stock');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-900">
            Inventory &amp; Catalog
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Perpetual inventory valuation ({formatUsd(totalInventoryValUsd)} on hand) · Auto-posts COGS on invoice sale
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCsvImport(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={() => openItemEditor('NEW')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Product / Service
          </button>
        </div>
      </div>

      {poFeedback && (
        <div className="px-4 py-2.5 bg-[#EEF5E7] border border-[#436B1E]/30 rounded-lg text-xs text-[#355616] flex items-center justify-between">
          <span>{poFeedback}</span>
          <button type="button" onClick={() => setPoFeedback(null)} className="font-medium hover:underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSubTab('catalog')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              subTab === 'catalog' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Products &amp; Services ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('movements')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              subTab === 'movements' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Stock Movements ({inventoryMovements.length})
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search SKU, item, or memo..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-md bg-white w-60"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear inventory search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {subTab === 'catalog' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4 text-left font-medium">SKU</th>
                  <th className="py-2.5 px-4 text-left font-medium">Item / Service</th>
                  <th className="py-2.5 px-4 text-left font-medium">Type</th>
                  <th className="py-2.5 px-4 text-right font-medium">Unit Cost (WAC)</th>
                  <th className="py-2.5 px-4 text-right font-medium">Sell Price (USD / ZiG)</th>
                  <th className="py-2.5 px-4 text-right font-medium">On Hand</th>
                  <th className="py-2.5 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((it) => {
                  const isLow = it.itemType === 'PRODUCT' && it.stockQty <= it.reorderLevel;
                  return (
                    <tr
                      key={it.id}
                      className="border-b border-slate-100 last:border-none hover:bg-slate-50/70"
                    >
                      <td className="py-3 px-4 font-mono font-medium text-slate-700">
                        {it.sku}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{it.name}</div>
                        <div className="text-[11px] text-slate-500">{it.description}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {it.itemType === 'PRODUCT' ? 'Tracked Stock' : 'Service'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {it.itemType === 'PRODUCT' ? formatUsd(it.unitCostUsdCents) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-medium text-slate-900">
                          {formatUsd(it.unitPriceUsdCents)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatZig(usdCentsToZigCents(it.unitPriceUsdCents, fx))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {it.itemType === 'PRODUCT' ? (
                          <span
                            className={`font-semibold ${
                              isLow ? 'text-amber-600' : 'text-slate-900'
                            }`}
                          >
                            {it.stockQty} {isLow ? '(Low)' : ''}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openItemEditor(it)}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            Edit
                          </button>
                          {it.itemType === 'PRODUCT' && (
                            <>
                              <button
                                type="button"
                                onClick={() => setPoPrefillItem(it)}
                                title="Create supplier Purchase Order"
                                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded ${
                                  isLow
                                    ? 'text-amber-800 bg-amber-100 hover:bg-amber-200'
                                    : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                                }`}
                              >
                                <ShoppingCart className="w-3 h-3" />
                                Order PO
                              </button>
                              <button
                                type="button"
                                onClick={() => openStockModal(it)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#436B1E] bg-[#EEF5E7] hover:bg-[#e1eed5] rounded"
                              >
                                <PackagePlus className="w-3 h-3" />
                                Restock / Adjust
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'movements' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-2.5 px-4 text-left font-medium">Date</th>
                  <th className="py-2.5 px-4 text-left font-medium">Item</th>
                  <th className="py-2.5 px-4 text-left font-medium">Type</th>
                  <th className="py-2.5 px-4 text-left font-medium">Reference / Memo</th>
                  <th className="py-2.5 px-4 text-right font-medium">Qty Delta</th>
                  <th className="py-2.5 px-4 text-right font-medium">Unit Cost</th>
                </tr>
              </thead>
              <tbody>
                {filteredMovements.map((m) => (
                  <tr key={m.id} className="border-b border-slate-100 last:border-none">
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {formatShortDate(m.movementDate)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono text-slate-500 mr-1.5">{m.sku}</span>
                      <span className="font-medium text-slate-900">{m.itemName}</span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{m.movementType}</td>
                    <td className="py-2.5 px-4 text-slate-600">{m.memo}</td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                        m.qtyDelta >= 0 ? 'text-[#16A34A]' : 'text-slate-900'
                      }`}
                    >
                      {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatUsd(m.unitCostUsdCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Item Modal */}
      {itemModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                {itemModal === 'NEW' ? 'Add Product or Service' : 'Edit Catalog Item'}
              </h3>
              <button
                type="button"
                onClick={() => setItemModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveItem} className="p-5 space-y-3 text-xs">
              {err && (
                <div className="p-2.5 text-red-700 bg-red-50 border border-red-200 rounded-md">
                  {err}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">SKU</label>
                  <input
                    required
                    value={itemForm.sku}
                    onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value })}
                    placeholder="HW-ROUTER"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Type</label>
                  <select
                    value={itemForm.itemType}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, itemType: e.target.value as ItemType })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="PRODUCT">Tracked Stock Product</option>
                    <option value="SERVICE">Service / Labor</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Item Name</label>
                <input
                  required
                  value={itemForm.name}
                  onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Description</label>
                <input
                  value={itemForm.description}
                  onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Selling Price (USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={itemForm.unitPriceStr}
                    onChange={(e) => setItemForm({ ...itemForm, unitPriceStr: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Unit Cost (USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={itemForm.itemType === 'SERVICE'}
                    value={itemForm.unitCostStr}
                    onChange={(e) => setItemForm({ ...itemForm, unitCostStr: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono tabular-nums disabled:bg-slate-100"
                  />
                </div>
              </div>

              {itemForm.itemType === 'PRODUCT' && (
                <div className="grid grid-cols-2 gap-3">
                  {itemModal === 'NEW' && (
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Opening Qty
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={itemForm.stockQty}
                        onChange={(e) =>
                          setItemForm({ ...itemForm, stockQty: Number(e.target.value) || 0 })
                        }
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono tabular-nums"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Reorder Alert At
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={itemForm.reorderLevel}
                      onChange={(e) =>
                        setItemForm({
                          ...itemForm,
                          reorderLevel: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono tabular-nums"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setItemModal(null)}
                  className="px-3.5 py-2 bg-slate-100 text-slate-700 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#436B1E] text-white font-medium rounded-md"
                >
                  Save Item
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Restock / Adjust Modal */}
      {stockModalItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowDownUp className="w-4 h-4 text-[#436B1E]" />
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Stock Update · {stockModalItem.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setStockModalItem(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveStock} className="p-5 space-y-3.5 text-xs">
              {err && (
                <div className="p-2.5 text-red-700 bg-red-50 border border-red-200 rounded-md">
                  {err}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setStockForm({ ...stockForm, mode: 'PURCHASE', qtyDelta: 10 })}
                  className={`py-2 px-3 rounded-md border font-medium ${
                    stockForm.mode === 'PURCHASE'
                      ? 'border-[#436B1E] bg-[#EEF5E7] text-[#355616]'
                      : 'border-slate-200 text-slate-700'
                  }`}
                >
                  Restock Purchase
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setStockForm({ ...stockForm, mode: 'ADJUSTMENT', qtyDelta: -1 })
                  }
                  className={`py-2 px-3 rounded-md border font-medium ${
                    stockForm.mode === 'ADJUSTMENT'
                      ? 'border-[#436B1E] bg-[#EEF5E7] text-[#355616]'
                      : 'border-slate-200 text-slate-700'
                  }`}
                >
                  Count Adjustment
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Quantity Delta
                  </label>
                  <input
                    type="number"
                    required
                    value={stockForm.qtyDelta}
                    onChange={(e) =>
                      setStockForm({ ...stockForm, qtyDelta: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Unit Cost (USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={stockForm.mode === 'ADJUSTMENT'}
                    value={stockForm.unitCostStr}
                    onChange={(e) => setStockForm({ ...stockForm, unitCostStr: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono tabular-nums disabled:bg-slate-100"
                  />
                </div>
              </div>

              {stockForm.mode === 'PURCHASE' && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Payment Source
                  </label>
                  <select
                    value={stockForm.paymentAccountId}
                    onChange={(e) =>
                      setStockForm({ ...stockForm, paymentAccountId: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="acc_cash_usd">1000 · Cash on Hand (USD)</option>
                    <option value="acc_bank_zig">1010 · TN Cybertech Bank (ZiG)</option>
                    <option value="acc_ap">2000 · Supplier Credit (AP)</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1">Memo</label>
                <input
                  required
                  value={stockForm.memo}
                  onChange={(e) => setStockForm({ ...stockForm, memo: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStockModalItem(null)}
                  className="px-3.5 py-2 bg-slate-100 text-slate-700 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#436B1E] text-white font-medium rounded-md"
                >
                  Apply &amp; Post to GL
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {poPrefillItem && (
        <PurchaseOrderModal
          editing={null}
          prefillItem={poPrefillItem}
          onClose={() => setPoPrefillItem(null)}
          onSaved={() => {
            const name = poPrefillItem.name;
            setPoPrefillItem(null);
            setPoFeedback(`Purchase Order created for ${name}. View and receive it under Purchases & Bills -> Purchase Orders.`);
          }}
        />
      )}
      <CsvBulkImportModal
        open={showCsvImport}
        mode="ITEMS"
        onClose={() => setShowCsvImport(false)}
        onImported={(summary) => {
          setShowCsvImport(false);
          setPoFeedback(summary);
        }}
      />
    </div>
  );
}
