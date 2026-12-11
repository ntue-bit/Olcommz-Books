import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { recordInvoicePayment } from '../db/engine.ts';
import { useBooks } from '../context/BooksContext.tsx';
import type { Invoice, PaymentMethod } from '../types/accounting.ts';
import {
  formatFxRate,
  formatUsd,
  formatZig,
  todayIso,
  usdCentsToZigCents,
  zigCentsToUsdCents,
} from '../utils/currency.ts';

interface RecordPaymentModalProps {
  invoice: Invoice | null;
  onClose: () => void;
  onPaymentRecorded: (receiptId: string) => void;
}

export function RecordPaymentModal({
  invoice,
  onClose,
  onPaymentRecorded,
}: RecordPaymentModalProps) {
  const { data, mutate } = useBooks();

  const defaultFxRateMicros = data?.settings.defaultFxRateMicros ?? 33_000_000;
  const remainingUsdCents = invoice
    ? Math.max(0, invoice.totalUsdCents - invoice.paidUsdCents - (invoice.creditedUsdCents ?? 0))
    : 0;

  const [paymentDate, setPaymentDate] = useState(todayIso());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('USD_CASH');
  const [fxRateStr, setFxRateStr] = useState(formatFxRate(defaultFxRateMicros));
  const [amountStr, setAmountStr] = useState((remainingUsdCents / 100).toFixed(2));
  const [settleFull, setSettleFull] = useState(true);
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!invoice) return;
    const rem = Math.max(
      0,
      invoice.totalUsdCents - invoice.paidUsdCents - (invoice.creditedUsdCents ?? 0)
    );
    setPaymentDate(todayIso());
    setPaymentMethod('USD_CASH');
    setFxRateStr(formatFxRate(defaultFxRateMicros));
    setAmountStr((rem / 100).toFixed(2));
    setSettleFull(true);
    setNotes('');
    setErr(null);
  }, [invoice, remainingUsdCents, defaultFxRateMicros]);

  const fxRateMicros = useMemo(() => {
    const n = Number.parseFloat(fxRateStr);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 1_000_000) : defaultFxRateMicros;
  }, [fxRateStr, defaultFxRateMicros]);

  if (!invoice || !data) return null;

  const handleMethodChange = (method: PaymentMethod) => {
    setPaymentMethod(method);
    if (method === 'USD_CASH') {
      setAmountStr((remainingUsdCents / 100).toFixed(2));
    } else {
      const zigCents = usdCentsToZigCents(remainingUsdCents, fxRateMicros);
      setAmountStr((zigCents / 100).toFixed(2));
    }
  };

  const amountCents = Math.max(0, Math.round((Number.parseFloat(amountStr) || 0) * 100));
  const previewUsdEquivalent =
    paymentMethod === 'USD_CASH'
      ? amountCents
      : zigCentsToUsdCents(amountCents, fxRateMicros);
  const fxDeltaUsd =
    paymentMethod === 'ZIG_BANK' && settleFull
      ? previewUsdEquivalent - remainingUsdCents
      : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (amountCents <= 0) {
      setErr('Enter a valid positive payment amount.');
      return;
    }
    try {
      const receiptId = await mutate((db) =>
        recordInvoicePayment(db, {
          invoiceId: invoice.id,
          paymentDate,
          paymentMethod,
          fxRateMicros,
          amountPaidCents: amountCents,
          settleFullRemaining: paymentMethod === 'ZIG_BANK' && settleFull,
          notes,
        })
      );
      onPaymentRecorded(receiptId);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to record payment');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Record Payment · Invoice #{invoice.invoiceNumber}
            </h3>
            <p className="text-xs text-slate-500">{invoice.customerName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment dialog"
            className="p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {err && (
            <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {err}
            </div>
          )}

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
            <span className="text-slate-600">Outstanding Balance</span>
            <div className="text-right font-mono tabular-nums">
              <div className="font-semibold text-slate-900">
                {formatUsd(remainingUsdCents)}
              </div>
              <div className="text-slate-500">
                {formatZig(usdCentsToZigCents(remainingUsdCents, invoice.fxRateMicros))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Date
              </label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Rate (1 USD = ZiG)
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={fxRateStr}
                onChange={(e) => setFxRateStr(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Payment Account &amp; Method
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleMethodChange('USD_CASH')}
                className={`px-3 py-2 text-xs font-medium rounded-md border text-left transition-colors ${
                  paymentMethod === 'USD_CASH'
                    ? 'border-[#436B1E] bg-[#EEF5E7] text-[#355616]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                USD Cash Drawer
              </button>
              <button
                type="button"
                onClick={() => handleMethodChange('ZIG_BANK')}
                className={`px-3 py-2 text-xs font-medium rounded-md border text-left transition-colors ${
                  paymentMethod === 'ZIG_BANK'
                    ? 'border-[#436B1E] bg-[#EEF5E7] text-[#355616]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                TN Cybertech (ZiG)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Amount Received ({paymentMethod === 'USD_CASH' ? 'USD' : 'ZiG'})
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
            />
            <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
              Equivalent: {formatUsd(previewUsdEquivalent)} ·{' '}
              {formatZig(
                paymentMethod === 'ZIG_BANK'
                  ? amountCents
                  : usdCentsToZigCents(amountCents, fxRateMicros)
              )}
            </p>
          </div>

          {paymentMethod === 'ZIG_BANK' && (
            <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={settleFull}
                onChange={(e) => setSettleFull(e.target.checked)}
                className="mt-0.5 accent-[#436B1E]"
              />
              <span>
                Close full remaining invoice balance (posts any exchange rate difference
                {fxDeltaUsd !== 0 ? ` of ${formatUsd(fxDeltaUsd)}` : ''} to Realized FX Gain/Loss)
              </span>
            </label>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Receipt Notes (optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Paid via Zipit / Cash handed to technician"
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md"
            >
              Confirm Payment &amp; Issue Receipt
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
