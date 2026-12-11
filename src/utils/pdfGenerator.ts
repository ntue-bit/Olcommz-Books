import { jsPDF } from 'jspdf';
import type { DocumentPaperProps } from '../components/DocumentPaper.tsx';
import { formatFxRate, formatLongDate, formatUsd, formatZig } from './currency.ts';

const OLIVE = [67, 107, 30] as const; // #436B1E
const OLIVE_LIGHT = [85, 139, 47] as const; // #558B2F
const CRIMSON = [198, 40, 40] as const; // #C62828
const CRIMSON_LIGHT = [229, 57, 53] as const; // #E53935
const ROYAL_BLUE = [21, 101, 192] as const; // #1565C0
const ROYAL_BLUE_LIGHT = [30, 136, 229] as const; // #1E88E5
const ICE_BLUE = [224, 242, 254] as const; // #E0F2FE

const INK_DARK = [17, 24, 39] as const; // #111827
const INK_BODY = [38, 38, 38] as const; // #262626
const INK_MUTED = [75, 85, 99] as const; // #4B5563
const INK_SUBTLE = [107, 114, 128] as const; // #6B7280
const GRAY_BOX = [243, 244, 246] as const; // #F3F4F6
const BORDER_LIGHT = [229, 231, 235] as const; // #E5E7EB
const BORDER_MED = [209, 213, 219] as const; // #D1D5DB

const PAGE_WIDTH = 210;
const MARGIN_X = 15;
const CONTENT_RIGHT = PAGE_WIDTH - MARGIN_X; // 195
const CONTENT_WIDTH = CONTENT_RIGHT - MARGIN_X; // 180
const PAGE_BOTTOM_SAFE = 253;

function drawOlcommzPrism(doc: jsPDF, originX: number, originY: number, widthMm: number) {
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

  // Left Crimson Red Facet
  fillTri(60, 6, 14, 88, 43, 72, CRIMSON);
  fillTri(60, 6, 43, 72, 60, 40, CRIMSON);
  fillTri(60, 6, 43, 72, 34, 77, CRIMSON_LIGHT);
  fillTri(60, 6, 34, 77, 56, 18, CRIMSON_LIGHT);

  // Right Royal Blue Facet
  fillTri(60, 6, 106, 88, 77, 72, ROYAL_BLUE);
  fillTri(60, 6, 77, 72, 60, 40, ROYAL_BLUE);
  fillTri(60, 6, 77, 72, 86, 77, ROYAL_BLUE_LIGHT);
  fillTri(60, 6, 86, 77, 64, 18, ROYAL_BLUE_LIGHT);

  // Bottom Olive Green Facet
  fillTri(14, 88, 106, 88, 77, 72, OLIVE);
  fillTri(14, 88, 77, 72, 43, 72, OLIVE);
  fillTri(28, 84, 92, 84, 77, 72, OLIVE_LIGHT);
  fillTri(28, 84, 77, 72, 43, 72, OLIVE_LIGHT);

  // Center Triangular Prism Highlight
  fillTri(60, 40, 77, 72, 43, 72, [255, 255, 255]);
  fillTri(60, 40, 69, 72, 43, 72, ICE_BLUE);
}

function drawTableHeader(doc: jsPDF, y: number) {
  doc.setFillColor(OLIVE[0], OLIVE[1], OLIVE[2]);
  doc.rect(MARGIN_X, y, CONTENT_WIDTH, 8.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);

  const textY = y + 5.4;
  doc.text('Items', MARGIN_X + 2.5, textY);
  doc.text('Quantity', 86, textY, { align: 'center' });
  doc.text('Price (USD)', 116, textY, { align: 'right' });
  doc.text('Price (ZIG)', 141, textY, { align: 'right' });
  doc.text('Amount (USD)', 166, textY, { align: 'right' });
  doc.text('Amount (ZIG)', CONTENT_RIGHT - 2.5, textY, { align: 'right' });

  return y + 8.2;
}

export function buildDocumentPdf(props: DocumentPaperProps): jsPDF {
  const {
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
  } = props;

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

  const footerDocPrefix =
    kind === 'INVOICE'
      ? 'Invoice '
      : kind === 'ESTIMATE'
        ? 'Estimate '
        : kind === 'CREDIT_NOTE'
          ? 'Credit Note '
          : kind === 'PURCHASE_ORDER'
            ? 'Purchase Order '
            : 'Receipt ';

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  // 1. Top-left Logo & Wordmark
  const logoCenterX = 36;
  drawOlcommzPrism(doc, logoCenterX - 9, 13.5, 18);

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

  // 2. Top-right Document Title + Optional Stamp + Company Details
  if (kind === 'INVOICE') {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(25);
    doc.setTextColor(INK_BODY[0], INK_BODY[1], INK_BODY[2]);
    doc.text('INVOICE', CONTENT_RIGHT, 22, { align: 'right' });
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(kind === 'PURCHASE_ORDER' ? 20 : kind === 'CREDIT_NOTE' ? 22 : 24);
    doc.setTextColor(INK_BODY[0], INK_BODY[1], INK_BODY[2]);
    const headingText =
      kind === 'ESTIMATE'
        ? 'ESTIMATE'
        : kind === 'CREDIT_NOTE'
          ? 'CREDIT NOTE'
          : kind === 'PURCHASE_ORDER'
            ? 'PURCHASE ORDER'
            : 'RECEIPT';
    doc.text(headingText, CONTENT_RIGHT, 22, { align: 'right' });

    const headingWidth = doc.getTextWidth(headingText);
    const badgeText =
      kind === 'ESTIMATE'
        ? 'QUOTATION'
        : kind === 'CREDIT_NOTE'
          ? 'SALES RETURN'
          : kind === 'PURCHASE_ORDER'
            ? 'SUPPLIER ORDER'
            : receiptSeal ?? 'PAID IN FULL';
    const badgeColor =
      kind === 'CREDIT_NOTE'
        ? CRIMSON
        : kind === 'PURCHASE_ORDER'
          ? ROYAL_BLUE
          : kind === 'RECEIPT' && receiptSeal === 'PARTIAL PAYMENT'
            ? ([180, 83, 9] as const)
            : OLIVE;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    const badgeWidth = doc.getTextWidth(badgeText) + 5;
    const badgeX = CONTENT_RIGHT - headingWidth - 4 - badgeWidth;
    doc.setDrawColor(badgeColor[0], badgeColor[1], badgeColor[2]);
    doc.setLineWidth(0.3);
    doc.rect(badgeX, 15.6, badgeWidth, 5.2);
    doc.setTextColor(badgeColor[0], badgeColor[1], badgeColor[2]);
    doc.text(badgeText, badgeX + badgeWidth / 2, 19.2, { align: 'center' });

    // Accent bar beneath ESTIMATE / RECEIPT / CREDIT NOTE / PURCHASE ORDER
    const barColor =
      kind === 'CREDIT_NOTE' ? CRIMSON : kind === 'PURCHASE_ORDER' ? ROYAL_BLUE : OLIVE;
    doc.setFillColor(barColor[0], barColor[1], barColor[2]);
    doc.rect(CONTENT_RIGHT - 28, 23.8, 28, 0.7, 'F');
  }

  let headerRightY = kind === 'INVOICE' ? 28.5 : 30.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
  doc.text(settings.companyName, CONTENT_RIGHT, headerRightY, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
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

  headerRightY += 6.2;
  const contactLines = [
    settings.phone ? `Phone: ${settings.phone}` : '',
    settings.mobile ? `Mobile: ${settings.mobile}` : '',
    settings.website || '',
  ].filter(Boolean);

  for (const line of contactLines) {
    doc.text(line, CONTENT_RIGHT, headerRightY, { align: 'right' });
    headerRightY += 4.1;
  }

  // 3. Full-width Divider
  let y = Math.max(headerRightY + 1.5, 65.5);
  doc.setDrawColor(BORDER_MED[0], BORDER_MED[1], BORDER_MED[2]);
  doc.setLineWidth(0.28);
  doc.line(MARGIN_X, y, CONTENT_RIGHT, y);

  // 4. Billing & Metadata Section
  y += 6.2;
  const billingStartY = y;

  // Left: Party info
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(INK_SUBTLE[0], INK_SUBTLE[1], INK_SUBTLE[2]);
  doc.text(partyHeading, MARGIN_X, y);

  y += 4.4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
  const customerTitle = (customerName || 'CASH CUSTOMER').toUpperCase();
  const wrappedName = doc.splitTextToSize(customerTitle, 82) as string[];
  doc.text(wrappedName, MARGIN_X, y);
  y += wrappedName.length * 4.2;

  if (customerEmail) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    doc.setTextColor(55, 65, 81);
    doc.text(customerEmail, MARGIN_X, y);
    y += 4.2;
  }

  if ((isReceipt || isCreditNote) && appliedInvoiceNumber) {
    y += 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(INK_MUTED[0], INK_MUTED[1], INK_MUTED[2]);
    const prefix = isCreditNote ? 'Credited against Invoice ' : 'Applied to Invoice ';
    doc.text(prefix, MARGIN_X, y);
    const prefixW = doc.getTextWidth(prefix);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(CRIMSON[0], CRIMSON[1], CRIMSON[2]);
    const invNumText = `#${appliedInvoiceNumber}`;
    doc.text(invNumText, MARGIN_X + prefixW, y);

    if (paymentMethodLabel) {
      const invW = doc.getTextWidth(invNumText);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(INK_MUTED[0], INK_MUTED[1], INK_MUTED[2]);
      doc.text(` · ${paymentMethodLabel}`, MARGIN_X + prefixW + invW, y);
    }
    y += 4.2;
  }

  // Right: Document Metadata & Dual Summary Box
  let metaY = billingStartY;
  const metaLabelX = 160;
  const metaValueX = CONTENT_RIGHT - 2;

  const metaRows: Array<{ label: string; value: string; isDocNumber?: boolean }> = [
    { label: numberLabel, value: documentNumber, isDocNumber: true },
    { label: dateLabel, value: formatLongDate(issueDate) },
    { label: secondaryDateLabel, value: secondaryDateValue },
  ];

  for (const row of metaRows) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(31, 41, 55);
    doc.text(row.label, metaLabelX, metaY, { align: 'right' });

    if (row.isDocNumber) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(CRIMSON[0], CRIMSON[1], CRIMSON[2]);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
    }
    doc.text(row.value, metaValueX, metaY, { align: 'right' });
    metaY += 4.4;
  }

  metaY += 0.8;
  doc.setFillColor(GRAY_BOX[0], GRAY_BOX[1], GRAY_BOX[2]);
  doc.rect(114, metaY, CONTENT_RIGHT - 114, 11.4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
  doc.text(summaryUsdLabel, metaLabelX, metaY + 4.4, { align: 'right' });
  doc.text(formatUsd(summaryUsd), metaValueX, metaY + 4.4, { align: 'right' });

  doc.text(summaryZigLabel, metaLabelX, metaY + 9.2, { align: 'right' });
  doc.text(formatZig(summaryZig), metaValueX, metaY + 9.2, { align: 'right' });

  metaY += 15.2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(INK_MUTED[0], INK_MUTED[1], INK_MUTED[2]);
  doc.text(
    `Exchange Rate: 1 USD = ${formatFxRate(fxRateMicros)} ZIG`,
    metaValueX,
    metaY,
    { align: 'right' }
  );

  // 5. Line Items Table
  y = Math.max(y, metaY) + 5;
  y = drawTableHeader(doc, y);

  const ensureSpace = (neededMm: number, withTableHeader = false) => {
    if (y + neededMm > PAGE_BOTTOM_SAFE) {
      doc.addPage();
      y = 18;
      if (withTableHeader) {
        y = drawTableHeader(doc, y);
      }
    }
  };

  for (const line of lines) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    const descLines = doc.splitTextToSize(line.description || '—', 57) as string[];
    const rowHeight = Math.max(7.2, descLines.length * 3.8 + 3.4);

    ensureSpace(rowHeight, true);

    const textStartY = y + 4.5;
    doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
    doc.text(descLines, MARGIN_X + 2.5, textStartY);
    doc.text(String(line.quantity), 86, textStartY, { align: 'center' });
    doc.text(formatUsd(line.unitPriceUsdCents), 116, textStartY, { align: 'right' });
    doc.text(formatZig(line.unitPriceZigCents), 141, textStartY, { align: 'right' });
    doc.text(formatUsd(line.amountUsdCents), 166, textStartY, { align: 'right' });
    doc.text(formatZig(line.amountZigCents), CONTENT_RIGHT - 2.5, textStartY, { align: 'right' });

    y += rowHeight;
    doc.setDrawColor(BORDER_LIGHT[0], BORDER_LIGHT[1], BORDER_LIGHT[2]);
    doc.setLineWidth(0.22);
    doc.line(MARGIN_X, y, CONTENT_RIGHT, y);
  }

  // 6. Totals Block
  const hasPartialBalance =
    isReceipt && typeof amountPaidUsdCents === 'number' && totalUsdCents > amountPaidUsdCents;
  ensureSpace(hasPartialBalance ? 26 : 19);

  // Row 1: Total
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
  doc.text('Total:', 138, y + 5.6, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.text(formatUsd(totalUsdCents), 166, y + 5.6, { align: 'right' });
  doc.text(formatZig(totalZigCents), CONTENT_RIGHT - 2.5, y + 5.6, { align: 'right' });

  y += 8.2;
  doc.setDrawColor(BORDER_LIGHT[0], BORDER_LIGHT[1], BORDER_LIGHT[2]);
  doc.setLineWidth(0.22);
  doc.line(84, y, CONTENT_RIGHT, y);

  // Row 2: Shaded Summary Total
  doc.setFillColor(GRAY_BOX[0], GRAY_BOX[1], GRAY_BOX[2]);
  doc.rect(84, y, CONTENT_RIGHT - 84, 8.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
  doc.text(footerTotalLabel, 138, y + 5.6, { align: 'right' });
  doc.text(formatUsd(summaryUsd), 166, y + 5.6, { align: 'right' });
  doc.text(formatZig(summaryZig), CONTENT_RIGHT - 2.5, y + 5.6, { align: 'right' });
  y += 8.2;

  if (hasPartialBalance) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(INK_MUTED[0], INK_MUTED[1], INK_MUTED[2]);
    doc.text('Balance Remaining:', 138, y + 5.2, { align: 'right' });
    doc.text(formatUsd(Math.max(0, totalUsdCents - amountPaidUsdCents)), 166, y + 5.2, {
      align: 'right',
    });
    doc.text(
      formatZig(Math.max(0, totalZigCents - (amountPaidZigCents ?? 0))),
      CONTENT_RIGHT - 2.5,
      y + 5.2,
      { align: 'right' }
    );
    y += 7.5;
  }

  // 7. Notes / Terms (Invoices & Estimates only — removed from Receipts)
  const wrappedNotes =
    !isReceipt && customNotes && customNotes.trim() !== ''
      ? (doc.splitTextToSize(customNotes.trim(), CONTENT_WIDTH) as string[])
      : [];

  if (wrappedNotes.length > 0) {
    ensureSpace(12 + wrappedNotes.length * 4.2);
    y += 6.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(55, 65, 81);
    doc.text('Notes / Terms', MARGIN_X, y);
    y += 4.4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(55, 65, 81);
    doc.text(wrappedNotes, MARGIN_X, y);
    y += wrappedNotes.length * 4.1 + 2;
  }

  if (isEstimate) {
    ensureSpace(22);
    y += 6;
    doc.setDrawColor(BORDER_MED[0], BORDER_MED[1], BORDER_MED[2]);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, y, CONTENT_RIGHT, y);
    y += 9;

    doc.setDrawColor(156, 163, 175);
    doc.line(MARGIN_X, y, MARGIN_X + 58, y);
    doc.line(CONTENT_RIGHT - 42, y, CONTENT_RIGHT, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(INK_MUTED[0], INK_MUTED[1], INK_MUTED[2]);
    doc.text('Client Acceptance & Signature', MARGIN_X, y + 4.2);
    doc.text('Date', CONTENT_RIGHT - 42, y + 4.2);
    y += 6;
  }

  // 8. Consistent Footer across all pages (Compact Banking Details + Tagline + Page Rule)
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);

    // Compact Banking Details Strip (256.5mm - 268mm)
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

    doc.setFont('helvetica', 'normal');
    doc.text(`${settings.bankAccountName} · `, MARGIN_X + 3, 265.1);
    const accNameW = doc.getTextWidth(`${settings.bankAccountName} · `);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(INK_DARK[0], INK_DARK[1], INK_DARK[2]);
    doc.text(settings.bankAccountNumber, MARGIN_X + 3 + accNameW, 265.1);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(OLIVE[0], OLIVE[1], OLIVE[2]);
    doc.text(settings.cashPaymentNote, CONTENT_RIGHT - 3, 265.1, { align: 'right' });

    // Tagline
    if (settings.tagline) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(INK_MUTED[0], INK_MUTED[1], INK_MUTED[2]);
      doc.text(settings.tagline, PAGE_WIDTH / 2, 274.2, { align: 'center' });
    }

    // Bottom Divider & Page Numbers
    doc.setDrawColor(BORDER_LIGHT[0], BORDER_LIGHT[1], BORDER_LIGHT[2]);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, 279.5, CONTENT_RIGHT, 279.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(INK_SUBTLE[0], INK_SUBTLE[1], INK_SUBTLE[2]);
    doc.text(footerDocPrefix, MARGIN_X, 285);
    const docPrefixW = doc.getTextWidth(footerDocPrefix);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(CRIMSON[0], CRIMSON[1], CRIMSON[2]);
    doc.text(`#${documentNumber}`, MARGIN_X + docPrefixW, 285);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(INK_SUBTLE[0], INK_SUBTLE[1], INK_SUBTLE[2]);
    doc.text(`Page ${page} of ${totalPages}`, CONTENT_RIGHT, 285, { align: 'right' });
  }

  return doc;
}

export function getDocumentPdfFilename(props: DocumentPaperProps): string {
  const safeNum = (props.documentNumber || 'document').replace(/[^a-zA-Z0-9_-]/g, '_');
  const label =
    props.kind === 'INVOICE'
      ? 'Invoice'
      : props.kind === 'ESTIMATE'
        ? 'Estimate'
        : props.kind === 'CREDIT_NOTE'
          ? 'CreditNote'
          : props.kind === 'PURCHASE_ORDER'
            ? 'PurchaseOrder'
            : 'Receipt';
  return `Olcommz_${label}_${safeNum}.pdf`;
}

export function buildDocumentPdfFile(props: DocumentPaperProps): {
  file: File;
  filename: string;
  blob: Blob;
} {
  const doc = buildDocumentPdf(props);
  const filename = getDocumentPdfFilename(props);
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });
  return { file, filename, blob };
}

export function downloadDocumentPdf(props: DocumentPaperProps): string {
  const { filename, blob } = buildDocumentPdfFile(props);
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
