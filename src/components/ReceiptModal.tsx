import { Printer, X } from 'lucide-react';
import type { BookingRecord, PropertySettings } from '../types';
import {
  formatBookingStatusLabel,
  formatKes,
  formatPaymentStatusLabel,
  formatPhoneDisplay,
  formatShortDate,
  formatTime12h,
} from '../lib/format';

interface ReceiptModalProps {
  booking: BookingRecord;
  settings: PropertySettings;
  onClose: () => void;
}

export function ReceiptModal({ booking, settings, onClose }: ReceiptModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#DDE3DF] bg-white shadow-xl">
        <div className="no-print flex items-center justify-between border-b border-[#DDE3DF] px-5 py-3.5">
          <h3 className="text-sm font-semibold text-[#18241E]">Booking Receipt</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F3D2E] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#164E3B]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DDE3DF] text-[#52615A] hover:bg-[#F4F7F5]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div id="printable-receipt" className="p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0F3D2E] pb-5">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#0F3D2E]">
                {settings.propertyName}
              </h1>
              <p className="mt-1 text-xs text-[#52615A]">{settings.tagline}</p>
              <p className="mt-0.5 text-xs text-[#52615A]">{settings.locationLabel}</p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs font-medium text-[#52615A]">Booking Reference</p>
              <p className="font-mono text-lg font-semibold text-[#0F3D2E] tabular-nums">
                {booking.reference}
              </p>
              <p className="mt-1 text-xs text-[#52615A]">
                Status: {formatBookingStatusLabel(booking.status)} ·{' '}
                {formatPaymentStatusLabel(booking.paymentStatus)}
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-[#52615A]">Guest Details</p>
              <p className="mt-1 font-semibold text-[#18241E]">{booking.guestName}</p>
              <p className="text-xs text-[#52615A] tabular-nums">
                {formatPhoneDisplay(booking.guestPhone)}
              </p>
              {booking.guestEmail && (
                <p className="text-xs text-[#52615A]">{booking.guestEmail}</p>
              )}
            </div>
            <div>
              <p className="text-xs font-medium text-[#52615A]">Stay Details</p>
              <p className="mt-1 font-semibold text-[#18241E]">{booking.unitName || 'Suite'}</p>
              <p className="text-xs text-[#52615A]">
                Check-in: {formatShortDate(booking.checkIn)} at{' '}
                {formatTime12h(booking.customCheckInTime)}
              </p>
              <p className="text-xs text-[#52615A]">
                Check-out: {formatShortDate(booking.checkOut)} at{' '}
                {formatTime12h(booking.customCheckOutTime)}
              </p>
              <p className="text-xs text-[#52615A]">
                {booking.nights} {booking.nights === 1 ? 'night' : 'nights'} · {booking.guestCount}{' '}
                {booking.guestCount === 1 ? 'guest' : 'guests'}
              </p>
            </div>
          </div>

          <div className="mt-6 border-t border-[#DDE3DF] pt-4">
            <p className="mb-2 text-xs font-semibold text-[#18241E]">Nightly Rate Breakdown</p>
            <div className="divide-y divide-[#DDE3DF]/70 text-xs">
              {booking.nightlyBreakdown.map((night) => (
                <div key={night.date} className="flex items-center justify-between py-2">
                  <span className="text-[#52615A] tabular-nums">
                    {formatShortDate(night.date)} — {night.label}
                  </span>
                  <span className="font-mono font-medium text-[#18241E] tabular-nums">
                    {formatKes(night.rateKes)}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between border-t-2 border-[#0F3D2E] pt-3 text-base font-semibold text-[#0F3D2E]">
              <span>Total Amount</span>
              <span className="font-mono tabular-nums">{formatKes(booking.totalAmountKes)}</span>
            </div>
          </div>

          {booking.payments && booking.payments.length > 0 && (
            <div className="mt-6 border-t border-[#DDE3DF] pt-4">
              <p className="mb-2 text-xs font-semibold text-[#18241E]">Payment Records</p>
              <div className="space-y-1.5 text-xs">
                {booking.payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-[#52615A]"
                  >
                    <span>
                      {p.method.replace('_', ' ').toUpperCase()} · {p.status.replace('_', ' ')}
                      {p.mpesaReceiptNumber ? ` · Receipt ${p.mpesaReceiptNumber}` : ''}
                    </span>
                    <span className="font-mono font-medium text-[#18241E] tabular-nums">
                      {formatKes(p.amountKes)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-8 border-t border-[#DDE3DF] pt-4 text-xs text-[#52615A]">
            <p>
              Free cancellation up to {settings.freeCancellationHours} hours before check-in.
            </p>
            <p className="mt-1 tabular-nums">
              Phone / WhatsApp: {settings.primaryPhone} · {settings.secondaryPhone}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
