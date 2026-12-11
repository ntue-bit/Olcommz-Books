import React, { useState } from 'react';
import { ArrowRightLeft, Check, CreditCard, Download, Mail, MessageSquare, Printer, X } from 'lucide-react';
import { DocumentPaper } from './DocumentPaper.tsx';
import type {
  CreditNote,
  Estimate,
  Invoice,
  OrganizationSettings,
  PurchaseOrder,
  Receipt,
} from '../types/accounting.ts';
import { formatLongDate } from '../utils/currency.ts';
import { buildDocumentPdfFile, downloadDocumentPdf } from '../utils/pdfGenerator.ts';
import { formatDocumentSharePayload, sharePdfForWhatsApp } from '../utils/shareFormat.ts';

export type ViewableDoc =
  | { type: 'INVOICE'; doc: Invoice }
  | { type: 'ESTIMATE'; doc: Estimate }
  | { type: 'RECEIPT'; doc: Receipt }
  | { type: 'CREDIT_NOTE'; doc: CreditNote }
  | { type: 'PURCHASE_ORDER'; doc: PurchaseOrder };

interface DocumentViewerModalProps {
  item: ViewableDoc | null;
  settings: OrganizationSettings;
  onClose: () => void;
  onConvertEstimate?: (estimateId: string) => void;
  onRecordPayment?: (invoice: Invoice) => void;
}

export function DocumentViewerModal({
  item,
  settings,
  onClose,
  onConvertEstimate,
  onRecordPayment,
}: DocumentViewerModalProps) {
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);
  const [whatsappStatus, setWhatsappStatus] = useState<string | null>(null);
  const [printHint, setPrintHint] = useState(false);

  if (!item) return null;

  let paperProps: React.ComponentProps<typeof DocumentPaper>;
  if (item.type === 'INVOICE') {
    const inv = item.doc;
    paperProps = {
      kind: 'INVOICE',
      settings,
      documentNumber: inv.invoiceNumber,
      customerName: inv.customerName ?? '',
      customerEmail: inv.customerEmail ?? '',
      issueDate: inv.issueDate,
      secondaryDateLabel: 'Payment Due:',
      secondaryDateValue: formatLongDate(inv.dueDate),
      fxRateMicros: inv.fxRateMicros,
      lines: inv.lines,
      totalUsdCents: inv.totalUsdCents,
      totalZigCents: inv.totalZigCents,
      amountPaidUsdCents: inv.paidUsdCents + (inv.creditedUsdCents ?? 0),
      amountPaidZigCents: inv.paidZigCents + (inv.creditedZigCents ?? 0),
      customNotes: inv.notes,
    };
  } else if (item.type === 'ESTIMATE') {
    const est = item.doc;
    paperProps = {
      kind: 'ESTIMATE',
      settings,
      documentNumber: est.estimateNumber,
      customerName: est.customerName ?? '',
      customerEmail: est.customerEmail ?? '',
      issueDate: est.issueDate,
      secondaryDateLabel: 'Valid Until:',
      secondaryDateValue: formatLongDate(est.validUntil),
      fxRateMicros: est.fxRateMicros,
      lines: est.lines,
      totalUsdCents: est.totalUsdCents,
      totalZigCents: est.totalZigCents,
      customNotes: est.notes,
    };
  } else if (item.type === 'CREDIT_NOTE') {
    const cn = item.doc;
    paperProps = {
      kind: 'CREDIT_NOTE',
      settings,
      documentNumber: cn.creditNoteNumber,
      customerName: cn.customerName ?? '',
      customerEmail: cn.customerEmail ?? '',
      issueDate: cn.issueDate,
      secondaryDateLabel: 'Inventory Return:',
      secondaryDateValue: cn.restockItems ? 'Restocked to Stock' : 'Allowance Only',
      fxRateMicros: cn.fxRateMicros,
      lines: cn.lines,
      totalUsdCents: cn.totalUsdCents,
      totalZigCents: cn.totalZigCents,
      appliedInvoiceNumber: cn.invoiceNumber,
      customNotes: cn.reason,
    };
  } else if (item.type === 'PURCHASE_ORDER') {
    const po = item.doc;
    paperProps = {
      kind: 'PURCHASE_ORDER',
      settings,
      documentNumber: po.poNumber,
      customerName: po.vendorName ?? '',
      customerEmail: po.vendorEmail ?? '',
      issueDate: po.orderDate,
      secondaryDateLabel: 'Expected Date:',
      secondaryDateValue: formatLongDate(po.expectedDate),
      fxRateMicros: po.fxRateMicros,
      lines: po.lines.map((l) => ({
        id: l.id,
        itemId: l.itemId,
        description: l.description,
        quantity: l.quantity,
        unitPriceUsdCents: l.unitCostUsdCents,
        unitPriceZigCents: l.unitCostZigCents,
        amountUsdCents: l.amountUsdCents,
        amountZigCents: l.amountZigCents,
        sortOrder: l.sortOrder,
      })),
      totalUsdCents: po.totalUsdCents,
      totalZigCents: po.totalZigCents,
      customNotes: po.notes,
    };
  } else {
    const rcpt = item.doc;
    const isFull =
      typeof rcpt.invoiceTotalUsdCents === 'number' &&
      typeof rcpt.invoicePaidUsdCents === 'number' &&
      rcpt.invoicePaidUsdCents >= rcpt.invoiceTotalUsdCents;
    paperProps = {
      kind: 'RECEIPT',
      settings,
      documentNumber: rcpt.receiptNumber,
      customerName: rcpt.customerName ?? '',
      customerEmail: rcpt.customerEmail ?? '',
      issueDate: rcpt.paymentDate,
      secondaryDateLabel: 'Payment Method:',
      secondaryDateValue:
        rcpt.paymentMethod === 'USD_CASH' ? 'USD Cash' : 'TN Cybertech Bank (ZiG)',
      fxRateMicros: rcpt.fxRateMicros,
      lines: rcpt.invoiceLines ?? [],
      totalUsdCents: rcpt.invoiceTotalUsdCents ?? rcpt.amountPaidUsdCents,
      totalZigCents:
        rcpt.invoiceTotalUsdCents && rcpt.invoiceTotalUsdCents !== rcpt.amountPaidUsdCents
          ? Math.round((rcpt.invoiceTotalUsdCents * rcpt.fxRateMicros) / 1_000_000)
          : rcpt.amountPaidZigCents,
      amountPaidUsdCents: rcpt.amountPaidUsdCents,
      amountPaidZigCents: rcpt.amountPaidZigCents,
      paymentMethodLabel:
        rcpt.paymentMethod === 'USD_CASH' ? 'USD Cash' : 'TN Cybertech Bank ZiG',
      appliedInvoiceNumber: rcpt.invoiceNumber,
      receiptSeal: isFull ? 'PAID IN FULL' : 'PARTIAL PAYMENT',
      customNotes: rcpt.notes,
    };
  }

  const handleDownloadPdf = () => {
    setPrintHint(false);
    const filename = downloadDocumentPdf(paperProps);
    setDownloadedFile(filename);
    window.setTimeout(() => setDownloadedFile(null), 3500);
  };

  const handlePrint = () => {
    setDownloadedFile(null);
    let insideIframe = false;
    try {
      insideIframe = window.self !== window.top;
    } catch {
      insideIframe = true;
    }
    try {
      window.print();
    } catch {
      insideIframe = true;
    }
    if (insideIframe) {
      setPrintHint(true);
    }
  };

  const sharePayload = formatDocumentSharePayload(paperProps);

  const handleShareWhatsAppPdf = async () => {
    setDownloadedFile(null);
    setPrintHint(false);
    const { file, filename, blob } = buildDocumentPdfFile(paperProps);
    const outcome = await sharePdfForWhatsApp({
      file,
      filename,
      blob,
      title: sharePayload.subject,
      text: sharePayload.whatsappText,
    });
    if (outcome.mode === 'NATIVE_SHARE') {
      setWhatsappStatus(`Shared ${outcome.filename} via your device share sheet.`);
    } else if (outcome.mode === 'DOWNLOAD_AND_COPY') {
      setWhatsappStatus(
        outcome.copiedText
          ? `Downloaded ${outcome.filename} and copied WhatsApp caption — attach the PDF file in WhatsApp and paste.`
          : `Downloaded ${outcome.filename} — attach the PDF file directly in WhatsApp.`
      );
    }
    if (outcome.mode !== 'CANCELLED') {
      window.setTimeout(() => setWhatsappStatus(null), 5000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 overflow-y-auto print-only-container">
      <div className="min-h-screen py-6 px-4 flex flex-col items-center">
        {/* Toolbar (hidden during print) */}
        <div className="no-print w-full max-w-[794px] mb-4 bg-white border border-slate-200 rounded-lg px-4 py-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-slate-900">
                {item.type === 'INVOICE'
                  ? `Invoice #${item.doc.invoiceNumber}`
                  : item.type === 'ESTIMATE'
                    ? `Estimate #${item.doc.estimateNumber}`
                    : item.type === 'CREDIT_NOTE'
                      ? `Credit Note #${item.doc.creditNoteNumber}`
                      : item.type === 'PURCHASE_ORDER'
                        ? `Purchase Order #${item.doc.poNumber}`
                        : `Receipt #${item.doc.receiptNumber}`}
              </span>
              <span className="text-xs text-slate-500">A4 Print-Ready Preview</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {item.type === 'ESTIMATE' &&
                item.doc.status !== 'CONVERTED' &&
                onConvertEstimate && (
                  <button
                    type="button"
                    onClick={() => onConvertEstimate(item.doc.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    Convert to Invoice
                  </button>
                )}

              {item.type === 'INVOICE' &&
                (item.doc.status === 'SENT' ||
                  item.doc.status === 'PARTIAL' ||
                  item.doc.status === 'OVERDUE') &&
                onRecordPayment && (
                  <button
                    type="button"
                    onClick={() => onRecordPayment(item.doc)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#436B1E] bg-[#EEF5E7] hover:bg-[#e1eed5] rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    Record Payment
                  </button>
                )}

              <button
                type="button"
                onClick={handleShareWhatsAppPdf}
                title="Share exact A4 PDF file to WhatsApp (or download PDF + copy message on desktop)"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {whatsappStatus ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <MessageSquare className="w-3.5 h-3.5" />
                )}
                {whatsappStatus ? 'PDF Ready' : 'WhatsApp PDF'}
              </button>

              <a
                href={sharePayload.mailtoHref}
                title={
                  sharePayload.recipientEmail
                    ? `Draft email to ${sharePayload.recipientEmail}`
                    : 'Open email draft'
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Mail className="w-3.5 h-3.5" />
                Email
              </a>

              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>

              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#436B1E] hover:bg-[#355616] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {downloadedFile ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {downloadedFile ? 'PDF Saved' : 'Download PDF'}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close preview"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {whatsappStatus && (
            <p className="mt-2 pt-2 border-t border-slate-100 text-xs text-emerald-700">
              {whatsappStatus}
            </p>
          )}

          {downloadedFile && (
            <p className="mt-2 pt-2 border-t border-slate-100 text-xs text-[#436B1E]">
              Saved {downloadedFile} directly to your downloads.
            </p>
          )}

          {printHint && (
            <p className="mt-2 pt-2 border-t border-slate-100 text-xs text-amber-800 bg-amber-50/70 px-2.5 py-1.5 rounded">
              Browser print dialogs are often blocked inside embedded preview frames. Use{' '}
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="font-semibold underline hover:text-amber-950"
              >
                Download PDF
              </button>{' '}
              to save and print your A4 document, or open the app in a standalone browser tab.
            </p>
          )}
        </div>

        {/* Exact A4 Document Sheet */}
        <DocumentPaper {...paperProps} />
      </div>
    </div>
  );
}

