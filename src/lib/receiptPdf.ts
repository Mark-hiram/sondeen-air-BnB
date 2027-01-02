import { jsPDF } from 'jspdf';
import type { BookingRecord, PropertySettings } from '../types';
import {
  formatBookingStatusLabel,
  formatDateTimeEat,
  formatKes,
  formatPaymentStatusLabel,
  formatPhoneDisplay,
  formatShortDate,
  formatTime12h,
} from './format';

function sanitizePdfText(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .replace(/\u2192/g, 'to')
    .replace(/\u2019|\u2018/g, "'")
    .replace(/\u201c|\u201d/g, '"')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getReceiptTotals(booking: BookingRecord): {
  verifiedPaidKes: number;
  balanceDueKes: number;
} {
  const fromRecords = (booking.payments ?? [])
    .filter((p) => p.status === 'verified_paid')
    .reduce((sum, p) => sum + Number(p.amountKes || 0), 0);

  const verifiedPaidKes =
    booking.paymentStatus === 'paid' && fromRecords === 0
      ? booking.totalAmountKes
      : fromRecords;

  const balanceDueKes = Math.max(0, booking.totalAmountKes - verifiedPaidKes);
  return { verifiedPaidKes, balanceDueKes };
}

export function downloadReceiptPdf(booking: BookingRecord, settings: PropertySettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const margin = 14;
  const contentW = pageW - margin * 2;

  const emerald: [number, number, number] = [15, 61, 46];
  const gold: [number, number, number] = [198, 156, 58];
  const goldSoft: [number, number, number] = [249, 242, 223];
  const emeraldSoft: [number, number, number] = [232, 240, 236];
  const ink: [number, number, number] = [24, 36, 30];
  const muted: [number, number, number] = [82, 97, 90];
  const hairline: [number, number, number] = [221, 227, 223];
  const surface: [number, number, number] = [247, 248, 246];

  const ensureSpace = (neededMm: number, currentY: number): number => {
    if (currentY + neededMm <= pageH - 18) return currentY;
    doc.addPage();
    doc.setDrawColor(...gold);
    doc.setLineWidth(0.6);
    doc.line(margin, 12, pageW - margin, 12);
    return 18;
  };

  // Header Banner
  doc.setFillColor(...emerald);
  doc.rect(0, 0, pageW, 38, 'F');
  doc.setFillColor(...gold);
  doc.rect(0, 38, pageW, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(sanitizePdfText(settings.propertyName), margin, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(232, 240, 236);
  doc.text(sanitizePdfText(settings.tagline), margin, 23.5);
  doc.setFontSize(8.5);
  doc.text(sanitizePdfText(settings.locationLabel), margin, 29.5);

  doc.setTextColor(229, 199, 115);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('BOOKING RECEIPT', pageW - margin, 14, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(sanitizePdfText(booking.reference), pageW - margin, 21.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(232, 240, 236);
  doc.text(
    `Issued: ${sanitizePdfText(formatDateTimeEat(booking.createdAt))}`,
    pageW - margin,
    27.5,
    { align: 'right' },
  );
  doc.text(
    sanitizePdfText(
      `${formatBookingStatusLabel(booking.status)}  |  ${formatPaymentStatusLabel(booking.paymentStatus)}`,
    ),
    pageW - margin,
    33,
    { align: 'right' },
  );

  let y = 48;

  // Hold Notice Banner if pending_payment
  if (booking.status === 'pending_payment' && booking.holdExpiresAt) {
    doc.setFillColor(...goldSoft);
    doc.setDrawColor(...gold);
    doc.setLineWidth(0.35);
    doc.roundedRect(margin, y, contentW, 11, 2, 2, 'FD');
    doc.setTextColor(141, 107, 29);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(
      `Temporary Hold: Dates held until ${sanitizePdfText(formatDateTimeEat(booking.holdExpiresAt))}. Confirmed once approved or paid.`,
      margin + 4,
      y + 7,
    );
    y += 17;
  }

  // Two-column Guest & Stay Card
  const cardH = 38;
  doc.setFillColor(...surface);
  doc.setDrawColor(...hairline);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentW, cardH, 2.5, 2.5, 'FD');

  const colMid = margin + contentW / 2;
  doc.setDrawColor(...hairline);
  doc.line(colMid, y + 4, colMid, y + cardH - 4);

  // Guest Details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...muted);
  doc.text('GUEST DETAILS', margin + 5, y + 8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...ink);
  doc.text(sanitizePdfText(booking.guestName), margin + 5, y + 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...muted);
  doc.text(`Phone: ${sanitizePdfText(formatPhoneDisplay(booking.guestPhone))}`, margin + 5, y + 21.5);
  if (booking.guestEmail) {
    doc.text(`Email: ${sanitizePdfText(booking.guestEmail)}`, margin + 5, y + 27);
  }
  doc.text(
    `Source: ${booking.source === 'walk_in' ? 'Walk-in reservation' : 'Online reservation'}`,
    margin + 5,
    y + 32.5,
  );

  // Stay Details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...muted);
  doc.text('STAY DETAILS', colMid + 5, y + 8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...emerald);
  doc.text(sanitizePdfText(booking.unitName || 'Suite'), colMid + 5, y + 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...muted);
  doc.text(
    `Check-in: ${sanitizePdfText(formatShortDate(booking.checkIn))} at ${sanitizePdfText(formatTime12h(booking.customCheckInTime))}`,
    colMid + 5,
    y + 21.5,
  );
  doc.text(
    `Check-out: ${sanitizePdfText(formatShortDate(booking.checkOut))} at ${sanitizePdfText(formatTime12h(booking.customCheckOutTime))}`,
    colMid + 5,
    y + 27,
  );
  doc.text(
    `${booking.nights} ${booking.nights === 1 ? 'night' : 'nights'}  |  ${booking.guestCount} ${booking.guestCount === 1 ? 'guest' : 'guests'}`,
    colMid + 5,
    y + 32.5,
  );

  y += cardH + 10;

  // Nightly Rate Breakdown Table
  y = ensureSpace(28, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...emerald);
  doc.text('Nightly Rate Breakdown', margin, y);
  y += 3.5;

  // Table header
  doc.setFillColor(...emeraldSoft);
  doc.rect(margin, y, contentW, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...emerald);
  doc.text('Date', margin + 3, y + 5.5);
  doc.text('Rate Description', margin + 45, y + 5.5);
  doc.text('Amount', pageW - margin - 3, y + 5.5, { align: 'right' });
  y += 8;

  booking.nightlyBreakdown.forEach((night, idx) => {
    y = ensureSpace(8, y);
    if (idx % 2 === 1) {
      doc.setFillColor(...surface);
      doc.rect(margin, y, contentW, 7.5, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...ink);
    doc.text(sanitizePdfText(formatShortDate(night.date)), margin + 3, y + 5.2);
    doc.setTextColor(...muted);
    doc.text(sanitizePdfText(night.label), margin + 45, y + 5.2);
    doc.setTextColor(...ink);
    doc.setFont('helvetica', 'bold');
    doc.text(sanitizePdfText(formatKes(night.rateKes)), pageW - margin - 3, y + 5.2, {
      align: 'right',
    });
    doc.setDrawColor(...hairline);
    doc.setLineWidth(0.2);
    doc.line(margin, y + 7.5, pageW - margin, y + 7.5);
    y += 7.5;
  });

  // Totals Summary Box
  const { verifiedPaidKes, balanceDueKes } = getReceiptTotals(booking);
  y += 5;
  y = ensureSpace(28, y);

  const summaryX = pageW - margin - 78;
  const summaryW = 78;

  doc.setFillColor(...surface);
  doc.setDrawColor(...hairline);
  doc.setLineWidth(0.3);
  doc.roundedRect(summaryX, y, summaryW, 25, 2, 2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...muted);
  doc.text('Total Stay Amount', summaryX + 4, y + 6.5);
  doc.setTextColor(...ink);
  doc.setFont('helvetica', 'bold');
  doc.text(sanitizePdfText(formatKes(booking.totalAmountKes)), summaryX + summaryW - 4, y + 6.5, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...muted);
  doc.text('Verified Payments', summaryX + 4, y + 13);
  doc.setTextColor(...emerald);
  doc.setFont('helvetica', 'bold');
  doc.text(sanitizePdfText(formatKes(verifiedPaidKes)), summaryX + summaryW - 4, y + 13, {
    align: 'right',
  });

  doc.setDrawColor(...gold);
  doc.setLineWidth(0.5);
  doc.line(summaryX + 3, y + 16, summaryX + summaryW - 3, y + 16);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...emerald);
  doc.text('Balance Due', summaryX + 4, y + 21.8);
  doc.text(sanitizePdfText(formatKes(balanceDueKes)), summaryX + summaryW - 4, y + 21.8, {
    align: 'right',
  });

  y += 33;

  // Payment Records Table (if any)
  if (booking.payments && booking.payments.length > 0) {
    y = ensureSpace(24, y);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...emerald);
    doc.text('Payment Records', margin, y);
    y += 3.5;

    doc.setFillColor(...emeraldSoft);
    doc.rect(margin, y, contentW, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...emerald);
    doc.text('Method', margin + 3, y + 5.5);
    doc.text('Status', margin + 40, y + 5.5);
    doc.text('Receipt / Reference', margin + 74, y + 5.5);
    doc.text('Amount', pageW - margin - 3, y + 5.5, { align: 'right' });
    y += 8;

    booking.payments.forEach((p, idx) => {
      y = ensureSpace(8, y);
      if (idx % 2 === 1) {
        doc.setFillColor(...surface);
        doc.rect(margin, y, contentW, 7.5, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(...ink);
      doc.text(sanitizePdfText(p.method.replace('_', ' ').toUpperCase()), margin + 3, y + 5.2);
      doc.setTextColor(...muted);
      doc.text(sanitizePdfText(p.status.replace('_', ' ')), margin + 40, y + 5.2);
      doc.text(
        sanitizePdfText(p.mpesaReceiptNumber || p.checkoutRequestId || '-'),
        margin + 74,
        y + 5.2,
      );
      doc.setTextColor(...ink);
      doc.setFont('helvetica', 'bold');
      doc.text(sanitizePdfText(formatKes(p.amountKes)), pageW - margin - 3, y + 5.2, {
        align: 'right',
      });
      doc.setDrawColor(...hairline);
      doc.setLineWidth(0.2);
      doc.line(margin, y + 7.5, pageW - margin, y + 7.5);
      y += 7.5;
    });

    y += 7;
  }

  // Notes (if present)
  if (booking.notes) {
    const wrappedNotes = doc.splitTextToSize(sanitizePdfText(booking.notes), contentW - 8);
    const boxH = Math.max(12, 8 + wrappedNotes.length * 4.5);
    y = ensureSpace(boxH + 4, y);
    doc.setFillColor(...surface);
    doc.setDrawColor(...hairline);
    doc.setLineWidth(0.25);
    doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...muted);
    doc.text('GUEST / ARRIVAL NOTE', margin + 4, y + 5.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...ink);
    doc.text(wrappedNotes, margin + 4, y + 10);
    y += boxH + 8;
  }

  // Footer
  const footerY = Math.max(y + 4, pageH - 36);
  const drawFooterY = footerY > pageH - 20 ? ensureSpace(28, y + 4) : footerY;

  doc.setDrawColor(...gold);
  doc.setLineWidth(0.45);
  doc.line(margin, drawFooterY, pageW - margin, drawFooterY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...emerald);
  doc.text(
    `Free cancellation up to ${settings.freeCancellationHours} hours before check-in.`,
    margin,
    drawFooterY + 6,
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  doc.text(
    `Phone / WhatsApp: ${sanitizePdfText(settings.primaryPhone)}  |  ${sanitizePdfText(settings.secondaryPhone)}`,
    margin,
    drawFooterY + 11.5,
  );
  if (settings.directionsNote) {
    const dirLines = doc.splitTextToSize(sanitizePdfText(settings.directionsNote), contentW);
    doc.text(dirLines.slice(0, 2), margin, drawFooterY + 16.5);
  }

  doc.setTextColor(...gold);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.text(
    `Thank you for choosing ${sanitizePdfText(settings.propertyName)}.`,
    pageW / 2,
    pageH - 10,
    { align: 'center' },
  );

  const safeRef = (booking.reference || 'booking').replace(/[^A-Za-z0-9_-]/g, '');
  doc.save(`sondip-receipt-${safeRef}.pdf`);
}
