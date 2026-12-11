import { jsPDF } from 'jspdf';
import type { CustomerStatement, OrganizationSettings } from '../types/accounting.ts';
import { formatLongDate, formatUsd, formatZig } from './currency.ts';

const OLIVE = [67, 107, 30] as const;
const OLIVE_LIGHT = [85, 139, 47] as const;
const CRIMSON = [198, 40, 40] as const;
const CRIMSON_LIGHT = [229, 57, 53] as const;
const ROYAL_BLUE = [21, 101, 192] as const;
const ROYAL_BLUE_LIGHT = [30, 136, 229] as const;
const ICE_BLUE = [224, 242, 254] as const;

const INK_DARK = [17, 24, 39] as const;
const INK_BODY = [38, 38, 38] as const;
const INK_MUTED = [75, 85, 99] as const;
const INK_SUBTLE = [107, 114, 128] as const;
const GRAY_BOX = [243, 244, 246] as const;
const BORDER_LIGHT = [229, 231, 235] as const;
const BORDER_MED = [209, 213, 219] as const;

const PAGE_WIDTH = 210;
const MARGIN_X = 15;
const CONTENT_RIGHT = PAGE_WIDTH - MARGIN_X;
const CONTENT_WIDTH = CONTENT_RIGHT - MARGIN_X;
const PAGE_BOTTOM_SAFE = 253;

function drawPrism(doc: jsPDF, originX: number, originY: number, widthMm: number) {
  const scale = widthMm / 120;
  const px = (x: number) => originX + x * scale;
  const py = (y: number) => originY + y * scale;

  const fillTri = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
    rgb: readonly [number, number, number]
  ) => {
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.triangle(px(x1), py(y1), px(x2), py(y2), px(x3), py(y3), 'F');
  };

  fillTri(60, 6, 14, 88, 43, 72, CRIMSON);
  fillTri(60, 6, 43, 72, 60, 40, CRIMSON);
  fillTri(60, 6, 43, 72, 34, 77, CRIMSON_LIGHT);
  fillTri(60, 6, 34, 77, 56, 18, CRIMSON_LIGHT);

  fillTri(60, 6, 106, 88, 77, 72, ROYAL_BLUE);
  fillTri(60, 6, 77, 72, 60, 40, ROYAL_BLUE);
  fillTri(60, 6, 77, 72, 86, 77, ROYAL_BLUE_LIGHT);
  fillTri(60, 6, 86, 77, 64, 18, ROYAL_BLUE_LIGHT);

  fillTri(14, 88, 106, 88, 77, 72, OLIVE);
  fillTri(14, 88, 77, 72, 43, 72, OLIVE);
  fillTri(28, 84, 92, 84, 77, 72, OLIVE_LIGHT);
  fillTri(28, 84, 77, 72, 43, 72, OLIVE_LIGHT);

  fillTri(60, 40, 77, 72, 43, 72, [255, 255, 255]);
  fillTri(60, 40, 69, 72, 43, 72, ICE_BLUE);
}

function drawStatementTableHeader(doc: jsPDF, y: number): number {
  doc.setFillColor(OLIVE[0], OLIVE[1], OLIVE[2]);
  doc.rect(MARGIN_X, y, CONTENT_WIDTH, 8.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(255, 255, 255);

  const ty = y + 5.4;
  doc.text('Date', MARGIN_X + 2.5, ty);
  doc.text('Activity / Reference', MARGIN_X + 25, ty);
  doc.text('Debit (USD)', 128, ty, { align: 'right' });
  doc.text('Credit (USD)', 151, ty, { align: 'right' });
  doc.text('Balance (USD)', 173, ty, { align: 'right' });
  doc.text('Balance (ZiG)', CONTENT_RIGHT - 2.5, ty, { align: 'right' });
  return y + 8.2;
}

export function buildCustomerStatementPdf(
  statement: CustomerStatement,
  settings: OrganizationSettings
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const stmtRef = `STMT-${statement.endDate.replace(/-/g, '')}`;

  // 1. Logo & Wordmark
  const logoCenterX = 36;
  drawPrism(doc, logoCenterX - 9, 13.5, 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(OLIVE[0], OLIVE[1], OLIVE[2]);
  doc.text('OLCOMMZ', logoCenterX, 36.2, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(INK_MUTED[0], INK_MUTED[1], INK_MUTED[2]);
  doc.text('INTERNATIONAL', logoCenterX + 0.5, 40.3, {
    align: 'center',
    charSpace: 1.5,
  });
  doc.setCharSpace(0);

  // 2. Right Title & Company Details
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(20);
  doc.setTextColor(INK_BODY[0], INK_BODY[1], INK_BODY[2]);
  doc.text('STATEMENT OF ACCOUNT', CONTENT_RIGHT, 22, { align: 'right' });

  doc.setFillColor(OLIVE[0], OLIVE[1], OLIVE[2]);
  doc.rect(CONTENT_RIGHT - 36, 23.8, 36, 0.7, 'F');

  let headerRightY = 30.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
  doc.text(settings.companyName, CONTENT_RIGHT, headerRightY, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(INK_BODY[0], INK_BODY[1], INK_BODY[2]);
  const addressLines = [
    settings.addressLine1,
    settings.bpnNumber,
    settings.addressLine2,
    settings.country,
  ].filter(Boolean);
  for (const line of addressLines) {
    headerRightY += 4.1;
    doc.text(line, CONTENT_RIGHT, headerRightY, { align: 'right' });
  }
  headerRightY += 5.8;
  const contactLines = [
    settings.phone ? `Phone: ${settings.phone}` : '',
    settings.mobile ? `Mobile: ${settings.mobile}` : '',
    settings.website || '',
  ].filter(Boolean);
  for (const line of contactLines) {
    doc.text(line, CONTENT_RIGHT, headerRightY, { align: 'right' });
    headerRightY += 4.1;
  }

  // 3. Divider
  let y = Math.max(headerRightY + 1.5, 65.5);
  doc.setDrawColor(BORDER_MED[0], BORDER_MED[1], BORDER_MED[2]);
  doc.setLineWidth(0.28);
  doc.line(MARGIN_X, y, CONTENT_RIGHT, y);

  // 4. Customer & Summary Block
  y += 6.2;
  const blockStartY = y;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(INK_SUBTLE[0], INK_SUBTLE[1], INK_SUBTLE[2]);
  doc.text('ACCOUNT HOLDER', MARGIN_X, y);

  y += 4.4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
  const custTitle = statement.customer.name.toUpperCase();
  const wrappedCust = doc.splitTextToSize(custTitle, 82) as string[];
  doc.text(wrappedCust, MARGIN_X, y);
  y += wrappedCust.length * 4.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(55, 65, 81);
  if (statement.customer.email) {
    doc.text(statement.customer.email, MARGIN_X, y);
    y += 4.1;
  }
  if (statement.customer.phone) {
    doc.text(statement.customer.phone, MARGIN_X, y);
    y += 4.1;
  }
  if (statement.customer.address) {
    doc.text(statement.customer.address, MARGIN_X, y);
    y += 4.1;
  }

  let metaY = blockStartY;
  const labelX = 160;
  const valX = CONTENT_RIGHT - 2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text('Statement Ref:', labelX, metaY, { align: 'right' });
  doc.setTextColor(CRIMSON[0], CRIMSON[1], CRIMSON[2]);
  doc.text(stmtRef, valX, metaY, { align: 'right' });
  metaY += 4.4;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(31, 41, 55);
  doc.text('Period From:', labelX, metaY, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
  doc.text(formatLongDate(statement.startDate), valX, metaY, { align: 'right' });
  metaY += 4.4;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(31, 41, 55);
  doc.text('Period To:', labelX, metaY, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
  doc.text(formatLongDate(statement.endDate), valX, metaY, { align: 'right' });
  metaY += 5.4;

  doc.setFillColor(GRAY_BOX[0], GRAY_BOX[1], GRAY_BOX[2]);
  doc.rect(114, metaY, CONTENT_RIGHT - 114, 11.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
  doc.text('Balance Due (USD):', labelX, metaY + 4.4, { align: 'right' });
  doc.text(formatUsd(statement.closingBalanceUsdCents), valX, metaY + 4.4, { align: 'right' });
  doc.text('Balance Due (ZiG):', labelX, metaY + 9.2, { align: 'right' });
  doc.text(formatZig(statement.closingBalanceZigCents), valX, metaY + 9.2, { align: 'right' });
  metaY += 14.5;

  // 5. Activity Table
  y = Math.max(y, metaY) + 5;
  y = drawStatementTableHeader(doc, y);

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > PAGE_BOTTOM_SAFE) {
      doc.addPage();
      y = 18;
      y = drawStatementTableHeader(doc, y);
    }
  };

  // Opening Balance row
  doc.setFillColor(249, 250, 251);
  doc.rect(MARGIN_X, y, CONTENT_WIDTH, 7.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.1);
  doc.setTextColor(INK_MUTED[0], INK_MUTED[1], INK_MUTED[2]);
  doc.text(statement.startDate, MARGIN_X + 2.5, y + 4.8);
  doc.text('Opening Balance Brought Forward', MARGIN_X + 25, y + 4.8);
  doc.text(formatUsd(statement.openingBalanceUsdCents), 173, y + 4.8, { align: 'right' });
  doc.text(formatZig(statement.openingBalanceZigCents), CONTENT_RIGHT - 2.5, y + 4.8, {
    align: 'right',
  });
  y += 7.2;
  doc.setDrawColor(BORDER_LIGHT[0], BORDER_LIGHT[1], BORDER_LIGHT[2]);
  doc.line(MARGIN_X, y, CONTENT_RIGHT, y);

  if (statement.lines.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(INK_SUBTLE[0], INK_SUBTLE[1], INK_SUBTLE[2]);
    doc.text('No account transactions recorded during this statement period.', MARGIN_X + 25, y + 6.5);
    y += 10;
  } else {
    for (const line of statement.lines) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.0);
      const wrappedDesc = doc.splitTextToSize(
        `${line.reference} — ${line.description}`,
        76
      ) as string[];
      const rowHeight = Math.max(7.2, wrappedDesc.length * 3.8 + 3.2);
      ensureSpace(rowHeight);

      const ty = y + 4.6;
      doc.setTextColor(INK_MUTED[0], INK_MUTED[1], INK_MUTED[2]);
      doc.text(line.date, MARGIN_X + 2.5, ty);
      doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
      doc.text(wrappedDesc, MARGIN_X + 25, ty);

      doc.text(line.debitUsdCents > 0 ? formatUsd(line.debitUsdCents) : '—', 128, ty, {
        align: 'right',
      });
      doc.text(line.creditUsdCents > 0 ? formatUsd(line.creditUsdCents) : '—', 151, ty, {
        align: 'right',
      });
      doc.setFont('helvetica', 'bold');
      doc.text(formatUsd(line.runningBalanceUsdCents), 173, ty, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(INK_MUTED[0], INK_MUTED[1], INK_MUTED[2]);
      doc.text(formatZig(line.runningBalanceZigCents), CONTENT_RIGHT - 2.5, ty, {
        align: 'right',
      });

      y += rowHeight;
      doc.setDrawColor(BORDER_LIGHT[0], BORDER_LIGHT[1], BORDER_LIGHT[2]);
      doc.setLineWidth(0.22);
      doc.line(MARGIN_X, y, CONTENT_RIGHT, y);
    }
  }

  // 6. Period Totals Summary
  ensureSpace(26);
  y += 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(INK_BODY[0], INK_BODY[1], INK_BODY[2]);
  doc.text('Total Billed in Period:', 142, y + 5, { align: 'right' });
  doc.text(formatUsd(statement.totalInvoicedUsdCents), 173, y + 5, { align: 'right' });
  doc.text(formatZig(statement.totalInvoicedZigCents), CONTENT_RIGHT - 2.5, y + 5, {
    align: 'right',
  });
  y += 6.5;

  doc.text('Total Payments & Credits:', 142, y + 5, { align: 'right' });
  doc.text(`(${formatUsd(statement.totalCreditedUsdCents)})`, 173, y + 5, { align: 'right' });
  doc.text(`(${formatZig(statement.totalCreditedZigCents)})`, CONTENT_RIGHT - 2.5, y + 5, {
    align: 'right',
  });
  y += 7.5;

  doc.setFillColor(GRAY_BOX[0], GRAY_BOX[1], GRAY_BOX[2]);
  doc.rect(84, y, CONTENT_RIGHT - 84, 8.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
  doc.text('Closing Balance Due:', 142, y + 5.7, { align: 'right' });
  doc.text(formatUsd(statement.closingBalanceUsdCents), 173, y + 5.7, { align: 'right' });
  doc.text(formatZig(statement.closingBalanceZigCents), CONTENT_RIGHT - 2.5, y + 5.7, {
    align: 'right',
  });
  y += 12;

  // 6b. Aggregated Unpaid Invoices Summary (when open invoices exist)
  if (statement.unpaidInvoices.length > 0) {
    if (y + 22 > PAGE_BOTTOM_SAFE) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(OLIVE[0], OLIVE[1], OLIVE[2]);
    doc.text(
      `OPEN UNPAID INVOICES (${statement.unpaidInvoices.length})`,
      MARGIN_X,
      y
    );
    y += 3;

    doc.setFillColor(243, 244, 246);
    doc.rect(MARGIN_X, y, CONTENT_WIDTH, 6.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(INK_MUTED[0], INK_MUTED[1], INK_MUTED[2]);
    doc.text('Invoice #', MARGIN_X + 2.5, y + 4.5);
    doc.text('Due Date', MARGIN_X + 34, y + 4.5);
    doc.text('Status', MARGIN_X + 68, y + 4.5);
    doc.text('Invoice Total', 132, y + 4.5, { align: 'right' });
    doc.text('Paid / Credited', 162, y + 4.5, { align: 'right' });
    doc.text('Balance Due (USD)', CONTENT_RIGHT - 2.5, y + 4.5, { align: 'right' });
    y += 6.8;

    for (const inv of statement.unpaidInvoices) {
      if (y + 6.8 > PAGE_BOTTOM_SAFE) {
        doc.addPage();
        y = 18;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(CRIMSON[0], CRIMSON[1], CRIMSON[2]);
      doc.text(`#${inv.invoiceNumber}`, MARGIN_X + 2.5, y + 4.5);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
      doc.text(inv.dueDate, MARGIN_X + 34, y + 4.5);
      doc.text(
        inv.daysOverdue > 0 ? `${inv.daysOverdue}d overdue` : 'Current',
        MARGIN_X + 68,
        y + 4.5
      );
      doc.text(formatUsd(inv.totalUsdCents), 132, y + 4.5, { align: 'right' });
      doc.text(
        formatUsd(inv.paidUsdCents + inv.creditedUsdCents),
        162,
        y + 4.5,
        { align: 'right' }
      );
      doc.setFont('helvetica', 'bold');
      doc.text(formatUsd(inv.balanceDueUsdCents), CONTENT_RIGHT - 2.5, y + 4.5, {
        align: 'right',
      });
      y += 6.5;
      doc.setDrawColor(BORDER_LIGHT[0], BORDER_LIGHT[1], BORDER_LIGHT[2]);
      doc.setLineWidth(0.2);
      doc.line(MARGIN_X, y, CONTENT_RIGHT, y);
    }

    if (y + 8 > PAGE_BOTTOM_SAFE) {
      doc.addPage();
      y = 18;
    }
    doc.setFillColor(238, 245, 231);
    doc.rect(MARGIN_X, y, CONTENT_WIDTH, 7.6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(OLIVE[0], OLIVE[1], OLIVE[2]);
    doc.text('Total Unpaid Balance Due:', 162, y + 5.1, { align: 'right' });
    doc.text(
      `${formatUsd(statement.totalUnpaidUsdCents)} (${formatZig(statement.totalUnpaidZigCents)})`,
      CONTENT_RIGHT - 2.5,
      y + 5.1,
      { align: 'right' }
    );
  }

  // 7. Consistent Banking Details Footer
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);

    doc.setFillColor(249, 250, 251);
    doc.setDrawColor(BORDER_LIGHT[0], BORDER_LIGHT[1], BORDER_LIGHT[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(MARGIN_X, 256.5, CONTENT_WIDTH, 11.2, 1.2, 1.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
    const bankPrefix = `${settings.bankTitle}: `;
    doc.text(bankPrefix, MARGIN_X + 3, 260.7);
    const bankPrefixW = doc.getTextWidth(bankPrefix);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(31, 41, 55);
    doc.text(
      `${settings.bankName} · ${settings.bankBranch}, ${settings.bankCity}`,
      MARGIN_X + 3 + bankPrefixW,
      260.7
    );

    doc.text(`${settings.bankAccountName} · `, MARGIN_X + 3, 265.1);
    const accNameW = doc.getTextWidth(`${settings.bankAccountName} · `);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
    doc.text(settings.bankAccountNumber, MARGIN_X + 3 + accNameW, 265.1);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(OLIVE[0], OLIVE[1], OLIVE[2]);
    doc.text(settings.cashPaymentNote, CONTENT_RIGHT - 3, 265.1, { align: 'right' });

    if (settings.tagline) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(INK_MUTED[0], INK_MUTED[1], INK_MUTED[2]);
      doc.text(settings.tagline, PAGE_WIDTH / 2, 274.2, { align: 'center' });
    }

    doc.setDrawColor(BORDER_LIGHT[0], BORDER_LIGHT[1], BORDER_LIGHT[2]);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, 279.5, CONTENT_RIGHT, 279.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(INK_SUBTLE[0], INK_SUBTLE[1], INK_SUBTLE[2]);
    doc.text('Statement ', MARGIN_X, 285);
    const prefixW = doc.getTextWidth('Statement ');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(CRIMSON[0], CRIMSON[1], CRIMSON[2]);
    doc.text(`#${stmtRef}`, MARGIN_X + prefixW, 285);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(INK_SUBTLE[0], INK_SUBTLE[1], INK_SUBTLE[2]);
    doc.text(`Page ${page} of ${totalPages}`, CONTENT_RIGHT, 285, { align: 'right' });
  }

  return doc;
}

export function getCustomerStatementPdfFilename(statement: CustomerStatement): string {
  const safeCustomer = statement.customer.name
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return `Olcommz_Statement_${safeCustomer || 'Customer'}_${statement.endDate}.pdf`;
}

export function buildCustomerStatementPdfFile(
  statement: CustomerStatement,
  settings: OrganizationSettings
): { file: File; filename: string; blob: Blob } {
  const doc = buildCustomerStatementPdf(statement, settings);
  const filename = getCustomerStatementPdfFilename(statement);
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });
  return { file, filename, blob };
}

export function downloadCustomerStatementPdf(
  statement: CustomerStatement,
  settings: OrganizationSettings
): string {
  const { filename, blob } = buildCustomerStatementPdfFile(statement, settings);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);

  return filename;
}
