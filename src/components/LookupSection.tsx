import { useState } from 'react';
import { Printer, Search } from 'lucide-react';
import type { BookingRecord, PropertySettings } from '../types';
import {
  bookingStatusTone,
  formatBookingStatusLabel,
  formatKes,
  formatPaymentStatusLabel,
  formatShortDate,
  formatTime12h,
  paymentStatusTone,
} from '../lib/format';

interface LookupSectionProps {
  settings: PropertySettings;
  onOpenReceipt: (booking: BookingRecord) => void;
}

export function LookupSection({ settings, onOpenReceipt }: LookupSectionProps) {
  const [reference, setReference] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelFeedback, setCancelFeedback] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setCancelFeedback('');
    setLoading(true);
    try {
      const res = await fetch(
        `/api/public/bookings/lookup?reference=${encodeURIComponent(
          reference.trim().toUpperCase(),
        )}&phone=${encodeURIComponent(phone.trim())}`,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Booking not found.');
      setBooking(data.booking as BookingRecord);
    } catch (err) {
      setBooking(null);
      setError(err instanceof Error ? err.message : 'Unable to find booking.');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!booking) return;
    setCancelling(true);
    setCancelFeedback('');
    setError('');
    try {
      const res = await fetch('/api/public/bookings/cancel-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reference: booking.reference,
          phone: phone.trim(),
          reason: cancelReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not process cancellation request.');
      setBooking(data.booking as BookingRecord);
      setCancelFeedback(data.message || 'Cancellation updated.');
      setCancelReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit request.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <section id="lookup" className="bg-white py-16 md:py-24">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          <p className="text-xs font-semibold tracking-wider text-[#8D6B1D]">Manage Your Stay</p>
          <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#0F3D2E] md:text-4xl">
            Look up or cancel a booking
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-[#52615A]">
            Enter your booking reference and the phone number you used when reserving. Free cancellation up to {settings.freeCancellationHours} hours before check-in.
          </p>
        </div>

        <form
          onSubmit={handleLookup}
          className="mt-8 grid gap-3 rounded-2xl border border-[#DDE3DF] bg-[#F7F8F6] p-4 sm:grid-cols-12 sm:p-5"
        >
          <div className="sm:col-span-4">
            <label htmlFor="lookup-ref" className="mb-1 block text-xs font-semibold text-[#18241E]">
              Booking Reference
            </label>
            <input
              id="lookup-ref"
              type="text"
              required
              value={reference}
              onChange={(e) => setReference(e.target.value.toUpperCase())}
              placeholder="SDB-2026-XXXX"
              className="h-11 w-full rounded-lg border border-[#DDE3DF] bg-white px-3 font-mono text-sm uppercase focus:border-[#0F3D2E] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-5">
            <label htmlFor="lookup-phone" className="mb-1 block text-xs font-semibold text-[#18241E]">
              Phone Number
            </label>
            <input
              id="lookup-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0712 345 678"
              className="h-11 w-full rounded-lg border border-[#DDE3DF] bg-white px-3 text-sm tabular-nums focus:border-[#0F3D2E] focus:outline-none"
            />
          </div>
          <div className="flex items-end sm:col-span-3">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0F3D2E] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#164E3B] disabled:opacity-50"
            >
              <Search className="h-4 w-4" />
              <span>{loading ? 'Searching...' : 'Find Booking'}</span>
            </button>
          </div>
        </form>

        {error && (
          <p className="mt-4 rounded-xl bg-[#FEE2E2] px-4 py-3 text-sm text-[#991B1B]">{error}</p>
        )}

        {booking && (
          <div className="mt-6 rounded-2xl border border-[#DDE3DF] bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DDE3DF] pb-4">
              <div>
                <p className="font-mono text-lg font-semibold text-[#0F3D2E] tabular-nums">
                  {booking.reference}
                </p>
                <p className="text-sm font-medium text-[#18241E]">
                  {booking.guestName} · {booking.unitName}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-medium">
                <span className={`rounded-md px-2.5 py-1 ${bookingStatusTone(booking.status)}`}>
                  {formatBookingStatusLabel(booking.status)}
                </span>
                <span className={`rounded-md px-2.5 py-1 ${paymentStatusTone(booking.paymentStatus)}`}>
                  {formatPaymentStatusLabel(booking.paymentStatus)}
                </span>
              </div>
            </div>

            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs text-[#52615A]">Check-in</p>
                <p className="font-medium text-[#18241E] tabular-nums">
                  {formatShortDate(booking.checkIn)}
                </p>
                <p className="text-xs text-[#52615A]">{formatTime12h(booking.customCheckInTime)}</p>
              </div>
              <div>
                <p className="text-xs text-[#52615A]">Check-out</p>
                <p className="font-medium text-[#18241E] tabular-nums">
                  {formatShortDate(booking.checkOut)}
                </p>
                <p className="text-xs text-[#52615A]">{formatTime12h(booking.customCheckOutTime)}</p>
              </div>
              <div>
                <p className="text-xs text-[#52615A]">Total</p>
                <p className="font-mono text-base font-semibold text-[#0F3D2E] tabular-nums">
                  {formatKes(booking.totalAmountKes)}
                </p>
                <p className="text-xs text-[#52615A]">
                  {booking.nights} {booking.nights === 1 ? 'night' : 'nights'} · {booking.guestCount}{' '}
                  {booking.guestCount === 1 ? 'guest' : 'guests'}
                </p>
              </div>
            </div>

            {cancelFeedback && (
              <div className="mt-4 rounded-xl bg-[#E8F0EC] p-3 text-xs text-[#0F3D2E]">
                {cancelFeedback}
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onOpenReceipt(booking)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#DDE3DF] px-4 text-xs font-semibold text-[#0F3D2E] hover:bg-[#F4F7F5]"
              >
                <Printer className="h-4 w-4" />
                <span>View Receipt</span>
              </button>
            </div>

            {(booking.status === 'confirmed' || booking.status === 'pending_payment') &&
              booking.cancellationStatus !== 'approved' && (
                <div className="mt-6 border-t border-[#DDE3DF] pt-5">
                  <p className="text-xs font-semibold text-[#18241E]">
                    {booking.cancellationFreeEligible
                      ? `Eligible for free cancellation (${settings.freeCancellationHours}+ hours before check-in)`
                      : `Within ${settings.freeCancellationHours} hours of check-in — host review required`}
                  </p>
                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Optional reason for cancelling"
                      className="h-11 flex-1 rounded-lg border border-[#DDE3DF] px-3 text-sm focus:border-[#0F3D2E] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={() => void handleCancelRequest()}
                      className="inline-flex h-11 items-center justify-center rounded-lg border border-[#991B1B] px-4 text-xs font-semibold text-[#991B1B] transition-colors hover:bg-[#FEE2E2] disabled:opacity-50 whitespace-nowrap"
                    >
                      {cancelling
                        ? 'Submitting...'
                        : booking.cancellationFreeEligible
                          ? 'Cancel Booking Free'
                          : 'Request Cancellation'}
                    </button>
                  </div>
                </div>
              )}
          </div>
        )}
      </div>
    </section>
  );
}
