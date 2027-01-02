import { useEffect, useState } from 'react';
import { Check, Clock, Download, Loader2, Printer, X } from 'lucide-react';
import type { BookingRecord, PropertySettings } from '../types';
import {
  formatBookingStatusLabel,
  formatDateTimeEat,
  formatKes,
  formatPaymentStatusLabel,
  formatPhoneDisplay,
  formatShortDate,
  formatTime12h,
} from '../lib/format';
import { downloadReceiptPdf, getReceiptTotals } from '../lib/receiptPdf';

interface ReceiptModalProps {
  booking: BookingRecord;
  settings: PropertySettings;
  onClose: () => void;
}

export function ReceiptModal({ booking, settings, onClose }: ReceiptModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const { verifiedPaidKes, balanceDueKes } = getReceiptTotals(booking);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handlePrint = () => {
    const prevTitle = document.title;
    document.title = `Sondip Receipt - ${booking.reference}`;
    window.print();
    window.setTimeout(() => {
      document.title = prevTitle;
    }, 300);
  };

  const handleDownloadPdf = () => {
    setPdfError('');
    setDownloading(true);
    try {
      downloadReceiptPdf(booking, settings);
      setDownloaded(true);
      window.setTimeout(() => setDownloaded(false), 2600);
    } catch (err) {
      console.error('Receipt PDF generation failed:', err);
      setPdfError('Could not generate PDF directly. Please use Print to save as PDF.');
    } finally {
      setDownloading(false);
    }
  };

  const isPaid = booking.paymentStatus === 'paid' || balanceDueKes === 0;
  const isCancelled = booking.status === 'cancelled' || booking.status === 'expired';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Booking receipt ${booking.reference}`}
      onClick={onClose}
      className="receipt-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="receipt-modal-shell animate-rise-in flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#DDE3DF] bg-[#F1F4F2] shadow-2xl dark:border-[#1E3A30] dark:bg-[#0B1C16]"
      >
        {/* Action Toolbar (hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#DDE3DF] bg-white px-4 py-3 dark:border-[#1E3A30] dark:bg-[#0E2019] sm:px-5">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-[#0F3D2E] dark:text-[#E5C773]">
              Official Booking Receipt
            </h3>
            <p className="truncate font-mono text-[11px] text-[#52615A] tabular-nums dark:text-[#A7B8B0]">
              {booking.reference}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#C69C3A] px-3.5 py-1.5 text-xs font-semibold text-[#0A291F] shadow-xs transition-colors hover:bg-[#AE8629] hover:text-white disabled:opacity-60"
            >
              {downloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : downloaded ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>{downloading ? 'Saving...' : downloaded ? 'Saved PDF' : 'Download PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F3D2E] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#164E3B] dark:border dark:border-[#2B5445] dark:bg-[#133529] dark:text-[#E5C773] dark:hover:bg-[#1B4A3A]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DDE3DF] text-[#52615A] transition-colors hover:bg-[#F4F7F5] dark:border-[#24463A] dark:text-[#A7B8B0] dark:hover:bg-[#163329]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {pdfError && (
          <div className="no-print border-b border-[#FECACA] bg-[#FEE2E2] px-5 py-2 text-xs text-[#991B1B]">
            {pdfError}
          </div>
        )}

        {/* Scrollable Paper Preview */}
        <div className="receipt-scroll-area flex-1 overflow-y-auto p-3 sm:p-6">
          {/* Always paper-white WYSIWYG receipt sheet for print & PDF accuracy */}
          <article
            id="printable-receipt"
            className="mx-auto w-full max-w-[680px] overflow-hidden rounded-xl border border-[#D4DCD7] bg-white text-[#18241E] shadow-sm"
          >
            {/* Emerald & Gold Brand Header Band */}
            <header className="receipt-header border-b-4 border-[#C69C3A] bg-[#0F3D2E] px-6 py-6 text-white sm:px-8">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-white">
                    {settings.propertyName}
                  </h1>
                  <p className="mt-1 text-xs text-[#E8F0EC]">{settings.tagline}</p>
                  <p className="mt-0.5 text-[11px] text-[#E8F0EC]/80">{settings.locationLabel}</p>
                </div>

                <div className="text-left sm:text-right">
                  <p className="text-[10px] font-semibold tracking-[0.16em] text-[#E5C773] uppercase">
                    Booking Receipt
                  </p>
                  <p className="mt-0.5 font-mono text-lg font-bold tracking-tight text-white tabular-nums">
                    {booking.reference}
                  </p>
                  <p className="mt-1 text-[11px] text-[#E8F0EC]/85 tabular-nums">
                    Issued: {formatDateTimeEat(booking.createdAt)}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/15 pt-3 text-[11px] font-semibold">
                <span
                  className={`rounded px-2.5 py-0.5 ${
                    isCancelled
                      ? 'bg-[#FEE2E2] text-[#991B1B]'
                      : booking.status === 'pending_payment'
                        ? 'bg-[#F9F2DF] text-[#8D6B1D]'
                        : 'bg-[#E5C773] text-[#0A291F]'
                  }`}
                >
                  {formatBookingStatusLabel(booking.status)}
                </span>
                <span
                  className={`rounded px-2.5 py-0.5 ${
                    isPaid
                      ? 'bg-[#D1FAE5] text-[#065F46]'
                      : 'bg-white/15 text-white'
                  }`}
                >
                  {formatPaymentStatusLabel(booking.paymentStatus)}
                </span>
              </div>
            </header>

            <div className="px-6 py-6 sm:px-8">
              {/* Hold Expiry Notice */}
              {booking.status === 'pending_payment' && booking.holdExpiresAt && (
                <div className="receipt-avoid-break mb-5 flex items-start gap-2.5 rounded-lg border border-[#C69C3A]/60 bg-[#F9F2DF] px-4 py-3 text-xs text-[#6B5012]">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#8D6B1D]" />
                  <div>
                    <span className="font-semibold">Temporary 2-hour hold.</span> Dates are held
                    until <span className="font-semibold">{formatDateTimeEat(booking.holdExpiresAt)}</span>{' '}
                    and confirm once approved by our team or payment is verified.
                  </div>
                </div>
              )}

              {/* Guest & Stay Summary Grid */}
              <section className="receipt-avoid-break grid gap-5 rounded-xl border border-[#DDE3DF] bg-[#F7F8F6] p-4 sm:grid-cols-2 sm:divide-x sm:divide-[#DDE3DF] sm:p-5">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold tracking-wider text-[#52615A] uppercase">
                    Guest Details
                  </p>
                  <p className="mt-1.5 text-base font-semibold text-[#18241E]">
                    {booking.guestName}
                  </p>
                  <p className="mt-1 text-xs text-[#52615A] tabular-nums">
                    {formatPhoneDisplay(booking.guestPhone)}
                  </p>
                  {booking.guestEmail && (
                    <p className="mt-0.5 truncate text-xs text-[#52615A]">{booking.guestEmail}</p>
                  )}
                  <p className="mt-1.5 text-[11px] text-[#52615A]">
                    {booking.source === 'walk_in' ? 'Walk-in reservation' : 'Online reservation'}
                  </p>
                </div>

                <div className="min-w-0 sm:pl-5">
                  <p className="text-[10px] font-semibold tracking-wider text-[#52615A] uppercase">
                    Stay Details
                  </p>
                  <p className="mt-1.5 text-base font-semibold text-[#0F3D2E]">
                    {booking.unitName || 'Suite'}
                  </p>
                  <p className="mt-1 text-xs text-[#18241E] tabular-nums">
                    <span className="text-[#52615A]">Check-in:</span>{' '}
                    {formatShortDate(booking.checkIn)} at {formatTime12h(booking.customCheckInTime)}
                  </p>
                  <p className="mt-0.5 text-xs text-[#18241E] tabular-nums">
                    <span className="text-[#52615A]">Check-out:</span>{' '}
                    {formatShortDate(booking.checkOut)} at {formatTime12h(booking.customCheckOutTime)}
                  </p>
                  <p className="mt-1.5 text-[11px] font-medium text-[#52615A] tabular-nums">
                    {booking.nights} {booking.nights === 1 ? 'night' : 'nights'} ·{' '}
                    {booking.guestCount} {booking.guestCount === 1 ? 'guest' : 'guests'}
                  </p>
                </div>
              </section>

              {/* Nightly Rate Breakdown Table */}
              <section className="mt-6">
                <h2 className="mb-2 text-xs font-semibold tracking-wider text-[#0F3D2E] uppercase">
                  Nightly Rate Breakdown
                </h2>
                <div className="overflow-hidden rounded-lg border border-[#DDE3DF]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-[#E8F0EC] text-[11px] font-semibold text-[#0F3D2E]">
                      <tr>
                        <th className="px-3.5 py-2.5">Date</th>
                        <th className="px-3.5 py-2.5">Rate Description</th>
                        <th className="px-3.5 py-2.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DDE3DF]">
                      {booking.nightlyBreakdown.map((night, idx) => (
                        <tr
                          key={night.date}
                          className={`receipt-avoid-break ${idx % 2 === 1 ? 'bg-[#F7F8F6]' : 'bg-white'}`}
                        >
                          <td className="px-3.5 py-2 font-medium text-[#18241E] tabular-nums">
                            {formatShortDate(night.date)}
                          </td>
                          <td className="px-3.5 py-2 text-[#52615A]">{night.label}</td>
                          <td className="px-3.5 py-2 text-right font-mono font-medium text-[#18241E] tabular-nums">
                            {formatKes(night.rateKes)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Totals Summary Box */}
                <div className="receipt-avoid-break mt-4 flex justify-end">
                  <div className="w-full max-w-[280px] rounded-lg border border-[#DDE3DF] bg-[#F7F8F6] p-3.5 text-xs">
                    <div className="flex items-center justify-between py-1 text-[#52615A]">
                      <span>Total Stay Amount</span>
                      <span className="font-mono font-semibold text-[#18241E] tabular-nums">
                        {formatKes(booking.totalAmountKes)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1 text-[#52615A]">
                      <span>Verified Payments</span>
                      <span className="font-mono font-semibold text-[#0F3D2E] tabular-nums">
                        {formatKes(verifiedPaidKes)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between border-t-2 border-[#C69C3A] pt-2 text-sm font-bold text-[#0F3D2E]">
                      <span>Balance Due</span>
                      <span className="font-mono tabular-nums">{formatKes(balanceDueKes)}</span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Payment Records */}
              {booking.payments && booking.payments.length > 0 && (
                <section className="receipt-avoid-break mt-6">
                  <h2 className="mb-2 text-xs font-semibold tracking-wider text-[#0F3D2E] uppercase">
                    Payment Records
                  </h2>
                  <div className="overflow-hidden rounded-lg border border-[#DDE3DF]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="bg-[#E8F0EC] text-[11px] font-semibold text-[#0F3D2E]">
                        <tr>
                          <th className="px-3.5 py-2">Method</th>
                          <th className="px-3.5 py-2">Status</th>
                          <th className="px-3.5 py-2">Receipt / Ref</th>
                          <th className="px-3.5 py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DDE3DF]">
                        {booking.payments.map((p, idx) => (
                          <tr
                            key={p.id}
                            className={idx % 2 === 1 ? 'bg-[#F7F8F6]' : 'bg-white'}
                          >
                            <td className="px-3.5 py-2 font-medium text-[#18241E]">
                              {p.method.replace('_', ' ').toUpperCase()}
                            </td>
                            <td className="px-3.5 py-2 text-[#52615A] capitalize">
                              {p.status.replace('_', ' ')}
                            </td>
                            <td className="px-3.5 py-2 font-mono text-[11px] text-[#52615A]">
                              {p.mpesaReceiptNumber || p.checkoutRequestId || '—'}
                            </td>
                            <td className="px-3.5 py-2 text-right font-mono font-medium text-[#18241E] tabular-nums">
                              {formatKes(p.amountKes)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Optional Guest / Arrival Notes */}
              {booking.notes && (
                <section className="receipt-avoid-break mt-6 rounded-lg border border-[#DDE3DF] bg-[#F7F8F6] px-4 py-3 text-xs">
                  <p className="text-[10px] font-semibold tracking-wider text-[#52615A] uppercase">
                    Arrival / Booking Note
                  </p>
                  <p className="mt-1 leading-relaxed text-[#18241E]">{booking.notes}</p>
                </section>
              )}

              {/* Official Footer */}
              <footer className="receipt-avoid-break mt-7 border-t-2 border-[#C69C3A] pt-4 text-xs text-[#52615A]">
                <p className="font-semibold text-[#0F3D2E]">
                  Free cancellation up to {settings.freeCancellationHours} hours before check-in.
                </p>
                <p className="mt-1 tabular-nums">
                  Phone / WhatsApp: {settings.primaryPhone} · {settings.secondaryPhone}
                </p>
                {settings.directionsNote && (
                  <p className="mt-1 text-[11px] leading-relaxed text-[#52615A]">
                    {settings.directionsNote}
                  </p>
                )}
                <p className="mt-4 text-center font-display text-xs italic text-[#8D6B1D]">
                  Thank you for choosing {settings.propertyName}.
                </p>
              </footer>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
