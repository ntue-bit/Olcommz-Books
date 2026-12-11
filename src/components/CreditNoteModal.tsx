import React, { useMemo, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { createCreditNote } from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import type { Invoice } from '../types/accounting.ts';
import { formatUsd, formatZig, todayIso, usdCentsToZigCents } from '../utils/currency.ts';

interface CreditNoteModalProps {
  invoice: Invoice | null;
  onClose: () => void;
  onCreated: (creditNoteId: string) => void;
}

export function CreditNoteModal({ invoice, onClose, onCreated }: CreditNoteModalProps) {
  const { data, mutate } = useBooks();

  const openInvoices = useMemo(() => {
    if (!data) return [];
    return data.invoices.filter((inv) => {
      if (inv.status === 'DRAFT' || inv.status === 'VOID') return false;
      const rem = inv.totalUsdCents - inv.paidUsdCents - (inv.creditedUsdCents ?? 0);
      return rem > 0;
    });
  }, [data]);

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(invoice?.id ?? '');
  const activeInvoice = useMemo(
    () =>
      invoice ??
      openInvoices.find((i) => i.id === selectedInvoiceId) ??
      openInvoices[0] ??
      null,
    [invoice, openInvoices, selectedInvoiceId]
  );

  const [issueDate, setIssueDate] = useState(todayIso());
  const [reason, setReason] = useState('Returned equipment / billing adjustment');
  const [restockItems, setRestockItems] = useState(true);
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    if (invoice) {
      invoice.lines.forEach((l) => {
        map[l.id] = 0;
      });
    }
    return map;
  });
  const [err, setErr] = useState<string | null>(null);

  React.useEffect(() => {
    if (activeInvoice) {
      const next: Record<string, number> = {};
      activeInvoice.lines.forEach((l) => {
        next[l.id] = 0;
      });
      setReturnQtyMap(next);
    }
  }, [activeInvoice?.id]);

  if (!data || !activeInvoice) return null;

  const remainingUsd = Math.max(
    0,
    activeInvoice.totalUsdCents -
      activeInvoice.paidUsdCents -
      (activeInvoice.creditedUsdCents ?? 0)
  );

  const selectedLines = activeInvoice.lines
    .map((l) => {
      const qty = Math.max(0, Math.min(l.quantity, Number(returnQtyMap[l.id] ?? 0)));
      return {
        lineId: l.id,
        itemId: l.itemId,
        description: l.description,
        quantity: qty,
        unitPriceUsdCents: l.unitPriceUsdCents,
        amountUsdCents: Math.round(qty * l.unitPriceUsdCents),
      };
    })
    .filter((l) => l.quantity > 0);

  const creditTotalUsd = selectedLines.reduce((s, l) => s + l.amountUsdCents, 0);
  const creditTotalZig = usdCentsToZigCents(creditTotalUsd, activeInvoice.fxRateMicros);

  const hasProductLines = selectedLines.some((l) => {
    if (!l.itemId) return false;
    const item = data.items.find((it) => it.id === l.itemId);
    return item?.itemType === 'PRODUCT';
  });

  const handleReturnAll = () => {
    const map: Record<string, number> = {};
    activeInvoice.lines.forEach((l) => {
      map[l.id] = l.quantity;
    });
    setReturnQtyMap(map);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (selectedLines.length === 0 || creditTotalUsd <= 0) {
      setErr('Specify at least one item quantity greater than zero to credit.');
      return;
    }
    if (creditTotalUsd > remainingUsd) {
      setErr(
        `Credit total (${formatUsd(creditTotalUsd)}) cannot exceed remaining unpaid invoice balance (${formatUsd(remainingUsd)}).`
      );
      return;
    }

    try {
      const cnId = await mutate((db) =>
        createCreditNote(db, {
          invoiceId: activeInvoice.id,
          issueDate,
          reason,
          restockItems,
          lines: selectedLines.map((l) => ({
            itemId: l.itemId,
            description: l.description,
            quantity: l.quantity,
            unitPriceUsdCents: l.unitPriceUsdCents,
          })),
        })
      );
      onCreated(cnId);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to issue credit note');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-[#C62828]" />
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Issue Credit Note &amp; Sales Return
              </h3>
              <p className="text-[11px] text-slate-500">
                Reverses revenue &amp; Accounts Receivable automatically in the General Ledger
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close credit note modal"
            className="p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
          {err && (
            <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {err}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Source Invoice</label>
              {invoice ? (
                <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-md font-medium text-slate-900">
                  <span className="font-mono font-semibold text-[#C62828] mr-1.5">
                    #{activeInvoice.invoiceNumber}
                  </span>
                  — {activeInvoice.customerName}
                </div>
              ) : (
                <select
                  value={activeInvoice.id}
                  onChange={(e) => setSelectedInvoiceId(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                >
                  {openInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      #{inv.invoiceNumber} — {inv.customerName} (Due{' '}
                      {formatUsd(inv.totalUsdCents - inv.paidUsdCents - (inv.creditedUsdCents ?? 0))}
                      )
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Credit Note Date</label>
              <input
                type="date"
                required
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
            <span className="text-slate-600">Remaining Unpaid Invoice Balance</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {formatUsd(remainingUsd)}
            </span>
          </div>

          {/* Line selection */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="font-medium text-slate-700">
                Select Returned / Credited Quantities
              </label>
              <button
                type="button"
                onClick={handleReturnAll}
                className="text-[11px] font-medium text-[#436B1E] hover:underline"
              >
                Credit All Lines
              </button>
            </div>
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-3 text-left font-medium">Item / Description</th>
                    <th className="py-2 px-2 text-right font-medium">Invoiced</th>
                    <th className="py-2 px-2 text-right font-medium">Unit Price</th>
                    <th className="py-2 px-3 text-right font-medium w-28">Return Qty</th>
                    <th className="py-2 px-3 text-right font-medium">Credit (USD)</th>
                  </tr>
                </thead>
                <tbody>
                  {activeInvoice.lines.map((line) => {
                    const retQty = Number(returnQtyMap[line.id] ?? 0);
                    const lineCredit = Math.round(retQty * line.unitPriceUsdCents);
                    return (
                      <tr key={line.id} className="border-b border-slate-100 last:border-none">
                        <td className="py-2 px-3 text-slate-800 whitespace-pre-line">
                          {line.description}
                        </td>
                        <td className="py-2 px-2 text-right font-mono text-slate-500">
                          {line.quantity}
                        </td>
                        <td className="py-2 px-2 text-right font-mono text-slate-600">
                          {formatUsd(line.unitPriceUsdCents)}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min={0}
                            max={line.quantity}
                            step="1"
                            value={retQty}
                            onChange={(e) => {
                              const v = Math.max(
                                0,
                                Math.min(line.quantity, Number.parseFloat(e.target.value) || 0)
                              );
                              setReturnQtyMap((prev) => ({ ...prev, [line.id]: v }));
                            }}
                            className="w-20 px-2 py-1 text-right font-mono border border-slate-300 rounded"
                          />
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-medium text-slate-900">
                          {formatUsd(lineCredit)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={restockItems}
              onChange={(e) => setRestockItems(e.target.checked)}
              className="mt-0.5 accent-[#436B1E]"
            />
            <span>
              Return physical hardware back into Inventory Stock (debits Inventory Asset 1300 and reverses COGS 5000{hasProductLines ? '' : ' when product SKUs are returned'})
            </span>
          </label>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Reason / Credit Note Memo</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Defective handset returned / Overbilled callout"
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>

          <div className="p-3 bg-[#EEF5E7] border border-[#436B1E]/30 rounded-lg flex items-center justify-between">
            <span className="font-medium text-[#355616]">Total Credit Note Value</span>
            <div className="text-right font-mono tabular-nums">
              <div className="font-bold text-[#355616] text-sm">{formatUsd(creditTotalUsd)}</div>
              <div className="text-[11px] text-[#436B1E]">{formatZig(creditTotalZig)}</div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-medium text-white bg-[#C62828] hover:bg-[#a61f1f] rounded-md"
            >
              Issue Credit Note &amp; Post Reversal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
