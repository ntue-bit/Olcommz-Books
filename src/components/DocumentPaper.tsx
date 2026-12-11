import React from 'react';
import { OlcommzLogo } from './OlcommzLogo.tsx';
import type { DocumentLine, OrganizationSettings } from '../types/accounting.ts';
import { formatFxRate, formatLongDate, formatUsd, formatZig } from '../utils/currency.ts';

export type DocumentKind = 'INVOICE' | 'ESTIMATE' | 'RECEIPT' | 'CREDIT_NOTE' | 'PURCHASE_ORDER';

export interface DocumentPaperProps {
  kind: DocumentKind;
  settings: OrganizationSettings;
  documentNumber: string;
  customerName: string;
  customerEmail: string;
  issueDate: string;
  secondaryDateLabel: string;
  secondaryDateValue: string;
  fxRateMicros: number;
  lines: DocumentLine[];
  totalUsdCents: number;
  totalZigCents: number;
  amountPaidUsdCents?: number;
  amountPaidZigCents?: number;
  paymentMethodLabel?: string;
  appliedInvoiceNumber?: string;
  receiptSeal?: 'PAID IN FULL' | 'PARTIAL PAYMENT';
  customNotes?: string;
}

export function DocumentPaper({
  kind,
  settings,
  documentNumber,
  customerName,
  customerEmail,
  issueDate,
  secondaryDateLabel,
  secondaryDateValue,
  fxRateMicros,
  lines,
  totalUsdCents,
  totalZigCents,
  amountPaidUsdCents,
  amountPaidZigCents,
  paymentMethodLabel,
  appliedInvoiceNumber,
  receiptSeal,
  customNotes,
}: DocumentPaperProps) {
  const isReceipt = kind === 'RECEIPT';
  const isEstimate = kind === 'ESTIMATE';
  const isCreditNote = kind === 'CREDIT_NOTE';
  const isPo = kind === 'PURCHASE_ORDER';

  const partyHeading =
    kind === 'INVOICE'
      ? 'BILL TO'
      : kind === 'ESTIMATE'
        ? 'PREPARED FOR'
        : kind === 'CREDIT_NOTE'
          ? 'CREDITED TO'
          : kind === 'PURCHASE_ORDER'
            ? 'SUPPLIER / VENDOR'
            : 'RECEIVED FROM';
  const numberLabel =
    kind === 'INVOICE'
      ? 'Invoice Number:'
      : kind === 'ESTIMATE'
        ? 'Estimate Number:'
        : kind === 'CREDIT_NOTE'
          ? 'Credit Note #:'
          : kind === 'PURCHASE_ORDER'
            ? 'PO Number:'
            : 'Receipt Number:';
  const dateLabel =
    kind === 'INVOICE'
      ? 'Invoice Date:'
      : kind === 'ESTIMATE'
        ? 'Estimate Date:'
        : kind === 'CREDIT_NOTE'
          ? 'Credit Date:'
          : kind === 'PURCHASE_ORDER'
            ? 'Order Date:'
            : 'Payment Date:';

  const summaryUsd = isReceipt
    ? (amountPaidUsdCents ?? totalUsdCents)
    : isCreditNote || isPo
      ? totalUsdCents
      : Math.max(0, totalUsdCents - (amountPaidUsdCents ?? 0));
  const summaryZig = isReceipt
    ? (amountPaidZigCents ?? totalZigCents)
    : isCreditNote || isPo
      ? totalZigCents
      : Math.max(0, totalZigCents - (amountPaidZigCents ?? 0));

  const summaryUsdLabel = isReceipt
    ? 'Amount Paid (USD):'
    : isEstimate
      ? 'Estimate Total (USD):'
      : isCreditNote
        ? 'Credit Total (USD):'
        : isPo
          ? 'Order Total (USD):'
          : 'Amount Due (USD):';
  const summaryZigLabel = isReceipt
    ? 'Amount Paid (ZIG):'
    : isEstimate
      ? 'Estimate Total (ZIG):'
      : isCreditNote
        ? 'Credit Total (ZIG):'
        : isPo
          ? 'Order Total (ZIG):'
          : 'Amount Due (ZIG):';
  const footerTotalLabel = isReceipt
    ? 'Amount Paid (USD / ZIG):'
    : isEstimate
      ? 'Estimated Total (USD / ZIG):'
      : isCreditNote
        ? 'Total Credited (USD / ZIG):'
        : isPo
          ? 'PO Total (USD / ZIG):'
          : 'Amount Due (USD / ZIG):';

  return (
    <div className="a4-document-sheet bg-white text-[#111827] w-full max-w-[794px] min-h-[1060px] mx-auto border border-slate-200 shadow-sm px-10 py-8 text-[12px] leading-[1.45] flex flex-col">
      <div className="flex-1">
        {/* Top Letterhead Split */}
        <div className="flex items-start justify-between gap-6">
          <div className="pt-1 pl-2">
            <OlcommzLogo />
          </div>

          <div className="text-right">
            {kind === 'INVOICE' && (
              <h1 className="font-sans text-[33px] font-normal tracking-[0.02em] text-[#262626] leading-none">
                INVOICE
              </h1>
            )}
            {kind === 'ESTIMATE' && (
              <div className="inline-flex flex-col items-end">
                <div className="flex items-center gap-2.5">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#436B1E] border border-[#436B1E] px-2 py-0.5">
                    Quotation
                  </span>
                  <h1 className="font-sans text-[31px] font-normal tracking-[0.02em] text-[#262626] leading-none">
                    ESTIMATE
                  </h1>
                </div>
                <div className="mt-1.5 h-[2px] w-28 bg-[#436B1E]" />
              </div>
            )}
            {kind === 'RECEIPT' && (
              <div className="inline-flex flex-col items-end">
                <div className="flex items-center gap-2.5">
                  {receiptSeal && (
                    <span
                      className={`text-[10px] font-bold uppercase tracking-[0.16em] px-2 py-0.5 border ${
                        receiptSeal === 'PAID IN FULL'
                          ? 'border-[#436B1E] text-[#436B1E]'
                          : 'border-amber-700 text-amber-700'
                      }`}
                    >
                      {receiptSeal}
                    </span>
                  )}
                  <h1 className="font-sans text-[31px] font-normal tracking-[0.02em] text-[#262626] leading-none">
                    RECEIPT
                  </h1>
                </div>
                <div className="mt-1.5 h-[2px] w-28 bg-[#436B1E]" />
              </div>
            )}

            {kind === 'CREDIT_NOTE' && (
              <div className="inline-flex flex-col items-end">
                <div className="flex items-center gap-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] px-2 py-0.5 border border-[#C62828] text-[#C62828]">
                    Sales Return
                  </span>
                  <h1 className="font-sans text-[29px] font-normal tracking-[0.02em] text-[#262626] leading-none">
                    CREDIT NOTE
                  </h1>
                </div>
                <div className="mt-1.5 h-[2px] w-28 bg-[#C62828]" />
              </div>
            )}

            {kind === 'PURCHASE_ORDER' && (
              <div className="inline-flex flex-col items-end">
                <div className="flex items-center gap-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] px-2 py-0.5 border border-[#1565C0] text-[#1565C0]">
                    Supplier Order
                  </span>
                  <h1 className="font-sans text-[27px] font-normal tracking-[0.02em] text-[#262626] leading-none">
                    PURCHASE ORDER
                  </h1>
                </div>
                <div className="mt-1.5 h-[2px] w-28 bg-[#1565C0]" />
              </div>
            )}

            <div className="mt-2.5 text-[11.5px] leading-[1.48] text-[#262626]">
              <p className="font-bold text-[#111827]">{settings.companyName}</p>
              <p>{settings.addressLine1}</p>
              <p>{settings.bpnNumber}</p>
              <p>{settings.addressLine2}</p>
              <p>{settings.country}</p>
            </div>

            <div className="mt-3 text-[11.5px] leading-[1.48] text-[#262626]">
              <p>Phone: {settings.phone}</p>
              <p>Mobile: {settings.mobile}</p>
              <p>{settings.website}</p>
            </div>
          </div>
        </div>

        {/* Horizontal Rule */}
        <hr className="border-t border-[#D1D5DB] my-3.5" />

        {/* Billing & Metadata Section */}
        <div className="flex items-start justify-between gap-8">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[#6B7280]">
              {partyHeading}
            </p>
            <p className="mt-0.5 text-[12px] font-bold text-[#111827] uppercase">
              {customerName}
            </p>
            {customerEmail && (
              <p className="text-[11.5px] text-[#374151]">{customerEmail}</p>
            )}
            {(isReceipt || isCreditNote) && appliedInvoiceNumber && (
              <p className="mt-2 text-[11px] text-[#4B5563]">
                {isCreditNote ? 'Credited against Invoice ' : 'Applied to Invoice '}
                <span className="font-semibold text-[#C62828]">#{appliedInvoiceNumber}</span>
                {paymentMethodLabel ? ` · ${paymentMethodLabel}` : ''}
              </p>
            )}
          </div>

          <div className="w-[330px] shrink-0 text-[11.5px]">
            <div className="grid grid-cols-[1fr_auto] gap-x-5 gap-y-1 text-right pr-2">
              <span className="font-semibold text-[#1F2937]">{numberLabel}</span>
              <span className="tabular-nums font-bold text-[#C62828]">{documentNumber}</span>

              <span className="font-semibold text-[#1F2937]">{dateLabel}</span>
              <span className="text-[#111827]">{formatLongDate(issueDate)}</span>

              <span className="font-semibold text-[#1F2937]">{secondaryDateLabel}</span>
              <span className="text-[#111827]">{secondaryDateValue}</span>
            </div>

            <div className="mt-2 bg-[#F3F4F6] px-2.5 py-2 grid grid-cols-[1fr_auto] gap-x-5 gap-y-1 text-right">
              <span className="font-bold text-[#111827]">{summaryUsdLabel}</span>
              <span className="font-bold tabular-nums text-[#111827]">{formatUsd(summaryUsd)}</span>

              <span className="font-bold text-[#111827]">{summaryZigLabel}</span>
              <span className="font-bold tabular-nums text-[#111827]">{formatZig(summaryZig)}</span>
            </div>

            <p className="mt-1.5 text-right pr-2 text-[11px] text-[#4B5563] tabular-nums">
              Exchange Rate: 1 USD = {formatFxRate(fxRateMicros)} ZIG
            </p>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="mt-3.5">
          <table className="a4-table w-full border-collapse">
            <thead>
              <tr className="bg-[#436B1E] text-white text-[11px] font-semibold">
                <th className="py-2 px-3 text-left w-[34%]">Items</th>
                <th className="py-2 px-2 text-center w-[10%]">Quantity</th>
                <th className="py-2 px-2.5 text-right w-[13%]">Price (USD)</th>
                <th className="py-2 px-2.5 text-right w-[14%]">Price (ZIG)</th>
                <th className="py-2 px-2.5 text-right w-[14%]">Amount (USD)</th>
                <th className="py-2 px-3 text-right w-[15%]">Amount (ZIG)</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, index) => (
                <tr
                  key={line.id || index}
                  className="border-b border-[#E5E7EB] text-[11px] text-[#111827] align-top"
                >
                  <td className="py-2 px-3 whitespace-pre-line font-normal leading-[1.35]">
                    {line.description}
                  </td>
                  <td className="py-2 px-2 text-center tabular-nums">
                    {line.quantity}
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums whitespace-nowrap">
                    {formatUsd(line.unitPriceUsdCents)}
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums whitespace-nowrap">
                    {formatZig(line.unitPriceZigCents)}
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums whitespace-nowrap">
                    {formatUsd(line.amountUsdCents)}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                    {formatZig(line.amountZigCents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals Block */}
        <div className="a4-avoid-break flex justify-end mt-0">
          <div className="w-[62%]">
            <div className="grid grid-cols-[1fr_115px_125px] items-center border-b border-[#E5E7EB] py-2 px-3 text-[11.5px]">
              <span className="text-right font-bold text-[#111827] pr-3">Total:</span>
              <span className="text-right tabular-nums text-[#111827]">
                {formatUsd(totalUsdCents)}
              </span>
              <span className="text-right tabular-nums text-[#111827]">
                {formatZig(totalZigCents)}
              </span>
            </div>

            <div className="grid grid-cols-[1fr_115px_125px] items-center bg-[#F3F4F6] py-2 px-3 text-[11.5px]">
              <span className="text-right font-bold text-[#111827] pr-3">
                {footerTotalLabel}
              </span>
              <span className="text-right font-bold tabular-nums text-[#111827]">
                {formatUsd(summaryUsd)}
              </span>
              <span className="text-right font-bold tabular-nums text-[#111827]">
                {formatZig(summaryZig)}
              </span>
            </div>

            {isReceipt && typeof amountPaidUsdCents === 'number' && totalUsdCents > amountPaidUsdCents && (
              <div className="grid grid-cols-[1fr_115px_125px] items-center py-1.5 px-3 text-[11px] text-[#4B5563]">
                <span className="text-right pr-3">Balance Remaining:</span>
                <span className="text-right tabular-nums">
                  {formatUsd(Math.max(0, totalUsdCents - amountPaidUsdCents))}
                </span>
                <span className="text-right tabular-nums">
                  {formatZig(Math.max(0, totalZigCents - (amountPaidZigCents ?? 0)))}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Notes / Terms (Invoices & Estimates only — omitted on Receipts) */}
        {!isReceipt && customNotes && customNotes.trim() !== '' && (
          <div className="a4-avoid-break mt-4 text-[11px] leading-[1.5] text-[#374151]">
            <p className="font-bold text-[#374151]">Notes / Terms</p>
            <p className="mt-0.5 whitespace-pre-line">{customNotes}</p>
          </div>
        )}

        {/* Estimate Acceptance Signature */}
        {isEstimate && (
          <div className="a4-avoid-break mt-6 pt-3 border-t border-dashed border-[#D1D5DB] flex items-end justify-between gap-8 text-[11px] text-[#4B5563]">
            <div className="w-56">
              <div className="h-7 border-b border-[#9CA3AF]" />
              <p className="mt-1">Client Acceptance &amp; Signature</p>
            </div>
            <div className="w-40">
              <div className="h-7 border-b border-[#9CA3AF]" />
              <p className="mt-1">Date</p>
            </div>
          </div>
        )}
      </div>

      {/* Compact Footer: Banking Details, Tagline & Page Rule */}
      <footer className="a4-avoid-break mt-6 pt-3 border-t border-[#E5E7EB]">
        <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded px-3 py-2 text-[10px] leading-[1.45] text-[#1F2937] flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <div>
            <span className="font-bold text-[#111827]">{settings.bankTitle}:</span>{' '}
            <span>
              {settings.bankName} · {settings.bankBranch}, {settings.bankCity}
            </span>
          </div>
          <div className="font-medium">
            <span>{settings.bankAccountName}</span> ·{' '}
            <span className="font-bold text-[#111827]">{settings.bankAccountNumber}</span> ·{' '}
            <span className="text-[#436B1E] font-semibold">{settings.cashPaymentNote}</span>
          </div>
        </div>

        <p className="mt-2.5 text-center text-[10.5px] text-[#4B5563]">
          {settings.tagline}
        </p>

        <div className="mt-2 pt-2 border-t border-[#E5E7EB] flex items-center justify-between text-[10.5px] text-[#6B7280]">
          <span>
            {kind === 'INVOICE'
              ? 'Invoice '
              : kind === 'ESTIMATE'
                ? 'Estimate '
                : kind === 'CREDIT_NOTE'
                  ? 'Credit Note '
                  : kind === 'PURCHASE_ORDER'
                    ? 'Purchase Order '
                    : 'Receipt '}
            <span className="font-bold text-[#C62828]">#{documentNumber}</span>
          </span>
          <span>Page 1 of 1</span>
        </div>
      </footer>
    </div>
  );
}
