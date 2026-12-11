import type { DocumentPaperProps } from '../components/DocumentPaper.tsx';
import type { CustomerStatement, OrganizationSettings } from '../types/accounting.ts';
import { formatLongDate, formatUsd, formatZig } from './currency.ts';

export interface SharePayload {
  recipientEmail: string;
  subject: string;
  body: string;
  mailtoHref: string;
  whatsappText: string;
}

function getKindTitle(kind: DocumentPaperProps['kind']): string {
  switch (kind) {
    case 'INVOICE':
      return 'Invoice';
    case 'ESTIMATE':
      return 'Estimate / Quotation';
    case 'RECEIPT':
      return 'Payment Receipt';
    case 'CREDIT_NOTE':
      return 'Credit Note';
    case 'PURCHASE_ORDER':
      return 'Purchase Order';
  }
}

export function formatDocumentSharePayload(props: DocumentPaperProps): SharePayload {
  const { settings } = props;
  const title = getKindTitle(props.kind);
  const docLabel = `${title} #${props.documentNumber}`;
  const paidOrCredited = props.amountPaidUsdCents ?? 0;
  const balanceUsd = Math.max(0, props.totalUsdCents - paidOrCredited);
  const paidZig = props.amountPaidZigCents ?? 0;
  const balanceZig = Math.max(0, props.totalZigCents - paidZig);

  const linesPreview = props.lines.slice(0, 6).map((l) => {
    const qtyLabel = Number.isInteger(l.quantity) ? String(l.quantity) : l.quantity.toFixed(2);
    return `- ${l.description} (x${qtyLabel}): ${formatUsd(l.amountUsdCents)}`;
  });
  if (props.lines.length > 6) {
    linesPreview.push(`- ...and ${props.lines.length - 6} more item(s)`);
  }

  const blocks: string[] = [
    `*${settings.companyName}* — ${docLabel}`,
    `${props.kind === 'PURCHASE_ORDER' ? 'Supplier' : 'Client'}: ${props.customerName}`,
    `Date: ${formatLongDate(props.issueDate)} | ${props.secondaryDateLabel} ${props.secondaryDateValue}`,
  ];

  if (props.appliedInvoiceNumber) {
    blocks.push(`Applied to Invoice: #${props.appliedInvoiceNumber}`);
  }

  if (linesPreview.length > 0) {
    blocks.push('', 'Items:', ...linesPreview);
  }

  blocks.push(
    '',
    `Total: ${formatUsd(props.totalUsdCents)} (${formatZig(props.totalZigCents)})`
  );

  if (props.kind === 'INVOICE' && paidOrCredited > 0) {
    blocks.push(
      `Paid / Credited: ${formatUsd(paidOrCredited)}`,
      `Balance Due: ${formatUsd(balanceUsd)} (${formatZig(balanceZig)})`
    );
  } else if (props.kind === 'RECEIPT') {
    blocks.push(
      `Amount Received: ${formatUsd(paidOrCredited)} (${formatZig(paidZig)})`,
      `Remaining Balance: ${formatUsd(balanceUsd)}`
    );
  }

  if (props.kind === 'INVOICE' || props.kind === 'ESTIMATE') {
    blocks.push(
      '',
      'Payment Details:',
      `${settings.bankName} · ${settings.bankBranch}`,
      `${settings.bankAccountName} · ${settings.bankAccountNumber}`,
      settings.cashPaymentNote
    );
  }

  blocks.push(
    '',
    `${settings.companyName} · ${settings.phone} / ${settings.mobile}`
  );

  const whatsappText = blocks.join('\n');
  const emailBody = whatsappText.replace(/\*/g, '');
  const subject = `${settings.companyName} — ${docLabel}`;
  const recipientEmail = props.customerEmail?.trim() ?? '';
  const mailtoHref = `mailto:${encodeURIComponent(recipientEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(emailBody)}`;

  return {
    recipientEmail,
    subject,
    body: emailBody,
    mailtoHref,
    whatsappText,
  };
}

export function formatStatementSharePayload(
  statement: CustomerStatement,
  settings: OrganizationSettings
): SharePayload {
  const subject = `${settings.companyName} — Statement of Account (${statement.customer.name})`;
  const unpaidLines =
    statement.unpaidInvoices.length > 0
      ? [
          '',
          `Open Unpaid Invoices (${statement.unpaidInvoices.length}):`,
          ...statement.unpaidInvoices.slice(0, 6).map(
            (inv) =>
              `- #${inv.invoiceNumber} (Due ${formatLongDate(inv.dueDate)}): ${formatUsd(inv.balanceDueUsdCents)}`
          ),
          ...(statement.unpaidInvoices.length > 6
            ? [`- ...and ${statement.unpaidInvoices.length - 6} more unpaid invoice(s)`]
            : []),
        ]
      : [];

  const lines: string[] = [
    `*${settings.companyName}* — Statement of Account`,
    `Client: ${statement.customer.name}`,
    `Period: ${formatLongDate(statement.startDate)} to ${formatLongDate(statement.endDate)}`,
    '',
    `Opening Balance: ${formatUsd(statement.openingBalanceUsdCents)}`,
    `Billed in Period: ${formatUsd(statement.totalInvoicedUsdCents)}`,
    `Payments & Credits: ${formatUsd(statement.totalCreditedUsdCents)}`,
    `Total Balance Due: ${formatUsd(statement.totalUnpaidUsdCents)} (${formatZig(statement.totalUnpaidZigCents)})`,
    ...unpaidLines,
    '',
    'Payment Details:',
    `${settings.bankName} · ${settings.bankBranch}`,
    `${settings.bankAccountName} · ${settings.bankAccountNumber}`,
    settings.cashPaymentNote,
    '',
    `${settings.companyName} · ${settings.phone} / ${settings.mobile}`,
  ];

  const whatsappText = lines.join('\n');
  const body = whatsappText.replace(/\*/g, '');
  const recipientEmail = statement.customer.email?.trim() ?? '';
  const mailtoHref = `mailto:${encodeURIComponent(recipientEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return {
    recipientEmail,
    subject,
    body,
    mailtoHref,
    whatsappText,
  };
}

export type PdfShareOutcome =
  | { mode: 'NATIVE_SHARE'; filename: string }
  | { mode: 'DOWNLOAD_AND_COPY'; filename: string; copiedText: boolean }
  | { mode: 'CANCELLED'; filename: string };

function triggerPdfBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Shares the exact vector A4 PDF via the OS native share sheet (WhatsApp on mobile/supported desktop)
 * when Web Share Level 2 file sharing is supported. Otherwise downloads the exact PDF file and copies
 * the formatted WhatsApp caption to clipboard so the user can drop the PDF into WhatsApp Web/Desktop.
 */
export async function sharePdfForWhatsApp(params: {
  file: File;
  filename: string;
  blob: Blob;
  title: string;
  text: string;
}): Promise<PdfShareOutcome> {
  const { file, filename, blob, title, text } = params;

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    let canShareFiles = false;
    try {
      canShareFiles = navigator.canShare({ files: [file] });
    } catch {
      canShareFiles = false;
    }

    if (canShareFiles) {
      try {
        await navigator.share({ files: [file], title, text });
        return { mode: 'NATIVE_SHARE', filename };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return { mode: 'CANCELLED', filename };
        }
        // Embedded iframe or desktop restriction — fall through to PDF download + clipboard copy
      }
    }
  }

  triggerPdfBlobDownload(blob, filename);

  let copiedText = false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      copiedText = true;
    } catch {
      copiedText = false;
    }
  }

  return { mode: 'DOWNLOAD_AND_COPY', filename, copiedText };
}
