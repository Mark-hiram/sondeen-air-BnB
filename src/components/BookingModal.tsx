import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MessageCircle,
  Printer,
  X,
} from 'lucide-react';
import type {
  BookingRecord,
  DateRangeItem,
  PriceQuote,
  PropertySettings,
  Unit,
} from '../types';
import {
  addDaysIso,
  formatDateTimeEat,
  formatKes,
  formatPhoneDisplay,
  formatShortDate,
  formatTime12h,
  getTodayIsoLocal,
  toWhatsAppHref,
} from '../lib/format';
import { AvailabilityCalendar } from './AvailabilityCalendar';
import { MpesaPayPanel } from './MpesaPayPanel';

interface BookingModalProps {
  units: Unit[];
  settings: PropertySettings;
  initialUnitId?: number;
  mpesaConfigured?: boolean;
  mpesaEnv?: 'sandbox' | 'production';
  onClose: () => void;
  onOpenReceipt: (booking: BookingRecord) => void;
}

export function BookingModal({
  units,
  settings,
  initialUnitId,
  mpesaConfigured = false,
  mpesaEnv = 'sandbox',
  onClose,
  onOpenReceipt,
}: BookingModalProps) {
  const defaultUnitId = initialUnitId ?? units[0]?.id ?? 0;
  const today = getTodayIsoLocal();

  const [unitId, setUnitId] = useState<number>(defaultUnitId);
  const [checkIn, setCheckIn] = useState<string>(today);
  const [checkOut, setCheckOut] = useState<string>(addDaysIso(today, 1));
  const [guestCount, setGuestCount] = useState<number>(1);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [showCalendar, setShowCalendar] = useState(true);

  const [unavailable, setUnavailable] = useState<DateRangeItem[]>([]);
  const [quote, setQuote] = useState<PriceQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);

  const selectedUnit = units.find((u) => u.id === unitId) ?? units[0];

  // Fetch unit availability
  useEffect(() => {
    if (!unitId) return;
    let cancelled = false;
    const from = getTodayIsoLocal();
    const to = addDaysIso(from, 150);
    fetch(
      `/api/public/availability?unitId=${unitId}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    )
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data: { unavailable: DateRangeItem[] }) => {
        if (!cancelled) setUnavailable(data.unavailable ?? []);
      })
      .catch(() => {
        if (!cancelled) setUnavailable([]);
      });
    return () => {
      cancelled = true;
    };
  }, [unitId]);

  // Keep guestCount within unit max
  useEffect(() => {
    if (selectedUnit && guestCount > selectedUnit.maxGuests) {
      setGuestCount(selectedUnit.maxGuests);
    }
  }, [selectedUnit, guestCount]);

  // Fetch authoritative server-side price quote
  useEffect(() => {
    if (!unitId || !checkIn || !checkOut || checkOut <= checkIn) {
      setQuote(null);
      setQuoteError(checkOut && checkIn && checkOut <= checkIn ? 'Check-out must be after check-in.' : '');
      return;
    }

    let cancelled = false;
    setQuoteLoading(true);
    setQuoteError('');
    fetch('/api/public/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unitId, checkIn, checkOut, guestCount }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not calculate price.');
        return data as PriceQuote;
      })
      .then((data) => {
        if (!cancelled) setQuote(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setQuote(null);
          setQuoteError(err instanceof Error ? err.message : 'Unable to calculate price.');
        }
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [unitId, checkIn, checkOut, guestCount]);

  const handleCalendarSelect = (iso: string) => {
    if (!checkIn || (checkIn && checkOut)) {
      setCheckIn(iso);
      setCheckOut('');
    } else if (iso <= checkIn) {
      setCheckIn(iso);
      setCheckOut('');
    } else {
      setCheckOut(iso);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (!checkIn || !checkOut || checkOut <= checkIn) {
      setSubmitError('Please select valid check-in and check-out dates.');
      return;
    }
    if (quote && !quote.available) {
      setSubmitError(quote.conflictReason || 'Selected dates are unavailable.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          unitId,
          checkIn,
          checkOut,
          guestCount,
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim(),
          guestEmail: guestEmail.trim(),
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not complete your booking.');
      }
      setConfirmedBooking(data.booking as BookingRecord);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Booking failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="animate-rise-in max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-t-3xl border border-[#DDE3DF] bg-white shadow-2xl dark:border-[#1E3A30] dark:bg-[#0E2019] sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#DDE3DF] bg-white/95 px-5 py-4 backdrop-blur-xs dark:border-[#1E3A30] dark:bg-[#0E2019]/95">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#0F3D2E] dark:text-[#E5C773]">
              {confirmedBooking ? 'Booking Summary' : 'Reserve Your Stay'}
            </h2>
            <p className="text-xs text-[#52615A] dark:text-[#A7B8B0]">
              {confirmedBooking
                ? `Reference ${confirmedBooking.reference}`
                : 'No account needed · Free cancellation up to 24 hours before check-in'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking window"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DDE3DF] text-[#52615A] hover:bg-[#F4F7F5] dark:border-[#24463A] dark:text-[#A7B8B0] dark:hover:bg-[#163329]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {confirmedBooking ? (
          <div className="p-6 sm:p-8">
            <div className="rounded-2xl border border-[#DDE3DF] bg-[#F7F8F6] p-6 dark:border-[#1E3A30] dark:bg-[#0A1914]">
              <div className="flex items-start gap-3">
                {confirmedBooking.status === 'pending_payment' ? (
                  <Clock className="mt-0.5 h-6 w-6 shrink-0 text-[#8D6B1D] dark:text-[#E5C773]" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#0F3D2E] dark:text-[#E5C773]" />
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-2xl font-semibold text-[#0F3D2E] dark:text-[#E8F0EC]">
                    {confirmedBooking.paymentStatus === 'paid'
                      ? 'Booking confirmed & paid'
                      : confirmedBooking.status === 'pending_payment'
                        ? 'Dates held for 2 hours — awaiting confirmation'
                        : 'Reservation confirmed'}
                  </h3>
                  <p className="mt-1 text-sm text-[#52615A] dark:text-[#A7B8B0]">
                    {confirmedBooking.status === 'pending_payment'
                      ? 'Your booking request is saved as pending payment. Dates are held until the time below and confirm once approved by our host or payment is verified.'
                      : 'Keep your booking reference safe to look up your stay or request changes anytime.'}
                  </p>
                </div>
              </div>

              <div className="mt-6 grid gap-4 border-t border-[#DDE3DF] pt-5 text-sm dark:border-[#1E3A30] sm:grid-cols-2">
                <div>
                  <p className="text-xs text-[#52615A] dark:text-[#A7B8B0]">Booking Reference</p>
                  <p className="mt-0.5 font-mono text-xl font-bold text-[#0F3D2E] tabular-nums dark:text-[#E5C773]">
                    {confirmedBooking.reference}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#52615A] dark:text-[#A7B8B0]">Total Amount</p>
                  <p className="mt-0.5 font-mono text-xl font-bold text-[#0F3D2E] tabular-nums dark:text-[#E5C773]">
                    {formatKes(confirmedBooking.totalAmountKes)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#52615A] dark:text-[#A7B8B0]">Unit & Guests</p>
                  <p className="mt-0.5 font-medium text-[#18241E] dark:text-[#E8F0EC]">
                    {confirmedBooking.unitName} · {confirmedBooking.guestCount}{' '}
                    {confirmedBooking.guestCount === 1 ? 'guest' : 'guests'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#52615A] dark:text-[#A7B8B0]">Check-in / Check-out</p>
                  <p className="mt-0.5 font-medium text-[#18241E] dark:text-[#E8F0EC]">
                    {formatShortDate(confirmedBooking.checkIn)} ({formatTime12h(confirmedBooking.customCheckInTime)}) →{' '}
                    {formatShortDate(confirmedBooking.checkOut)} ({formatTime12h(confirmedBooking.customCheckOutTime)})
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#52615A] dark:text-[#A7B8B0]">Guest</p>
                  <p className="mt-0.5 font-medium text-[#18241E] dark:text-[#E8F0EC]">
                    {confirmedBooking.guestName} · {formatPhoneDisplay(confirmedBooking.guestPhone)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#52615A] dark:text-[#A7B8B0]">
                    {confirmedBooking.status === 'pending_payment' ? 'Hold Expires' : 'Payment Status'}
                  </p>
                  <p className="mt-0.5 font-medium text-[#18241E] dark:text-[#E8F0EC]">
                    {confirmedBooking.paymentStatus === 'paid'
                      ? 'Paid (Verified)'
                      : confirmedBooking.status === 'pending_payment'
                        ? formatDateTimeEat(confirmedBooking.holdExpiresAt)
                        : 'Confirmed by host'}
                  </p>
                </div>
              </div>
            </div>

            <MpesaPayPanel
              booking={confirmedBooking}
              bookingPhone={guestPhone.trim() || confirmedBooking.guestPhone}
              mpesaConfigured={mpesaConfigured}
              mpesaEnv={mpesaEnv}
              onBookingUpdated={(updated) => setConfirmedBooking(updated)}
            />

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => onOpenReceipt(confirmedBooking)}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#0F3D2E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#164E3B] dark:bg-[#C69C3A] dark:text-[#0A291F] dark:hover:bg-[#D8B55B]"
              >
                <Printer className="h-4 w-4" />
                <span>Print Receipt</span>
              </button>
              <a
                href={toWhatsAppHref(
                  settings.primaryPhone,
                  `Hello Sondeep Air BnB! I have just booked ${confirmedBooking.unitName} (${confirmedBooking.reference}) from ${confirmedBooking.checkIn} to ${confirmedBooking.checkOut} for ${confirmedBooking.guestName}.`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-lg border border-[#0F3D2E] px-5 py-2.5 text-sm font-semibold text-[#0F3D2E] hover:bg-[#E8F0EC] dark:border-[#2B5445] dark:text-[#E5C773] dark:hover:bg-[#163329]"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Share on WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[46px] items-center justify-center rounded-lg border border-[#DDE3DF] px-5 py-2.5 text-sm font-medium text-[#52615A] hover:bg-[#F4F7F5] dark:border-[#24463A] dark:text-[#A7B8B0] dark:hover:bg-[#163329]"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid gap-6 p-5 sm:p-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]">
                  Select Unit
                </label>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {units.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setUnitId(u.id)}
                      className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
                        u.id === unitId
                          ? 'border-[#0F3D2E] bg-[#E8F0EC] dark:border-[#C69C3A] dark:bg-[#133529]'
                          : 'border-[#DDE3DF] bg-white hover:bg-[#F7F8F6] dark:border-[#24463A] dark:bg-[#0A1914] dark:hover:bg-[#132E24]'
                      }`}
                    >
                      <span className="text-sm font-semibold text-[#0F3D2E] dark:text-[#E8F0EC]">{u.name}</span>
                      <span className="mt-0.5 font-mono text-xs text-[#52615A] tabular-nums dark:text-[#A7B8B0]">
                        {formatKes(u.baseRateKes)}/night · Max {u.maxGuests}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="bk-checkin" className="mb-1 block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]">
                    Check-in
                  </label>
                  <input
                    id="bk-checkin"
                    type="date"
                    min={today}
                    value={checkIn}
                    onChange={(e) => setCheckIn(e.target.value)}
                    required
                    className="h-11 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums focus:border-[#0F3D2E] focus:outline-none dark:border-[#24463A] dark:bg-[#081410] dark:text-[#E8F0EC] dark:focus:border-[#C69C3A]"
                  />
                </div>
                <div>
                  <label htmlFor="bk-checkout" className="mb-1 block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]">
                    Check-out
                  </label>
                  <input
                    id="bk-checkout"
                    type="date"
                    min={checkIn ? addDaysIso(checkIn, 1) : addDaysIso(today, 1)}
                    value={checkOut}
                    onChange={(e) => setCheckOut(e.target.value)}
                    required
                    className="h-11 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums focus:border-[#0F3D2E] focus:outline-none dark:border-[#24463A] dark:bg-[#081410] dark:text-[#E8F0EC] dark:focus:border-[#C69C3A]"
                  />
                </div>
                <div>
                  <label htmlFor="bk-guests" className="mb-1 block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]">
                    Guests
                  </label>
                  <select
                    id="bk-guests"
                    value={guestCount}
                    onChange={(e) => setGuestCount(Number(e.target.value))}
                    className="h-11 w-full rounded-lg border border-[#DDE3DF] bg-white px-3 text-sm focus:border-[#0F3D2E] focus:outline-none dark:border-[#24463A] dark:bg-[#081410] dark:text-[#E8F0EC] dark:focus:border-[#C69C3A]"
                  >
                    {Array.from({ length: selectedUnit?.maxGuests ?? 2 }).map((_, i) => (
                      <option key={i + 1} value={i + 1}>
                        {i + 1} {i === 0 ? 'Guest' : 'Guests'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]">
                    Availability Calendar
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCalendar((v) => !v)}
                    className="text-xs font-medium text-[#0F3D2E] underline-offset-2 hover:underline dark:text-[#E5C773]"
                  >
                    {showCalendar ? 'Hide' : 'Show'}
                  </button>
                </div>
                {showCalendar && (
                  <AvailabilityCalendar
                    unavailable={unavailable}
                    selectedCheckIn={checkIn}
                    selectedCheckOut={checkOut}
                    onSelectDate={handleCalendarSelect}
                    compact
                  />
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="bk-name" className="mb-1 block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]">
                    Full Name
                  </label>
                  <input
                    id="bk-name"
                    type="text"
                    required
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="e.g. Jane Wanjiku"
                    className="h-11 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm focus:border-[#0F3D2E] focus:outline-none dark:border-[#24463A] dark:bg-[#081410] dark:text-[#E8F0EC] dark:placeholder:text-[#5F756B] dark:focus:border-[#C69C3A]"
                  />
                </div>
                <div>
                  <label htmlFor="bk-phone" className="mb-1 block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]">
                    Phone Number (Call / WhatsApp)
                  </label>
                  <input
                    id="bk-phone"
                    type="tel"
                    required
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="0712 345 678"
                    className="h-11 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums focus:border-[#0F3D2E] focus:outline-none dark:border-[#24463A] dark:bg-[#081410] dark:text-[#E8F0EC] dark:placeholder:text-[#5F756B] dark:focus:border-[#C69C3A]"
                  />
                </div>
                <div>
                  <label htmlFor="bk-email" className="mb-1 block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]">
                    Email <span className="font-normal text-[#52615A] dark:text-[#A7B8B0]">(optional)</span>
                  </label>
                  <input
                    id="bk-email"
                    type="email"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="h-11 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm focus:border-[#0F3D2E] focus:outline-none dark:border-[#24463A] dark:bg-[#081410] dark:text-[#E8F0EC] dark:placeholder:text-[#5F756B] dark:focus:border-[#C69C3A]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="bk-notes" className="mb-1 block text-xs font-semibold text-[#18241E] dark:text-[#E8F0EC]">
                    Arrival Note <span className="font-normal text-[#52615A] dark:text-[#A7B8B0]">(optional)</span>
                  </label>
                  <input
                    id="bk-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Preferred arrival time or special request"
                    className="h-11 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm focus:border-[#0F3D2E] focus:outline-none dark:border-[#24463A] dark:bg-[#081410] dark:text-[#E8F0EC] dark:placeholder:text-[#5F756B] dark:focus:border-[#C69C3A]"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-[#DDE3DF] bg-[#F7F8F6] p-5 dark:border-[#1E3A30] dark:bg-[#0A1914] lg:col-span-5">
              <div>
                <h3 className="text-sm font-semibold text-[#0F3D2E] dark:text-[#E5C773]">Price Summary</h3>
                <p className="mt-0.5 text-xs text-[#52615A] dark:text-[#A7B8B0]">
                  Calculated securely on our server · Default check-in{' '}
                  {formatTime12h(settings.defaultCheckInTime)}, check-out{' '}
                  {formatTime12h(settings.defaultCheckOutTime)} (adjustable by host)
                </p>

                <div className="mt-4 min-h-[120px] border-y border-[#DDE3DF] py-3 dark:border-[#1E3A30]">
                  {quoteLoading ? (
                    <div className="space-y-2 py-2">
                      <div className="h-4 w-3/4 animate-pulse rounded bg-[#E8F0EC] dark:bg-[#163329]" />
                      <div className="h-4 w-1/2 animate-pulse rounded bg-[#E8F0EC] dark:bg-[#163329]" />
                    </div>
                  ) : quoteError ? (
                    <p className="text-xs text-[#991B1B] dark:text-[#FCA5A5]">{quoteError}</p>
                  ) : quote ? (
                    <div className="space-y-2 text-xs">
                      {!quote.available && (
                        <div className="rounded-lg bg-[#FEE2E2] p-2.5 text-[#991B1B] dark:bg-[#3B1515] dark:text-[#FCA5A5]">
                          {quote.conflictReason}
                        </div>
                      )}
                      {quote.nightlyBreakdown.slice(0, 6).map((n) => (
                        <div key={n.date} className="flex items-center justify-between">
                          <span className="text-[#52615A] tabular-nums dark:text-[#A7B8B0]">
                            {formatShortDate(n.date)} · {n.label}
                          </span>
                          <span className="font-mono font-medium text-[#18241E] tabular-nums dark:text-[#E8F0EC]">
                            {formatKes(n.rateKes)}
                          </span>
                        </div>
                      ))}
                      {quote.nightlyBreakdown.length > 6 && (
                        <p className="text-[11px] text-[#52615A] dark:text-[#A7B8B0]">
                          + {quote.nightlyBreakdown.length - 6} more nights
                        </p>
                      )}
                      <div className="flex items-center justify-between border-t border-[#DDE3DF] pt-2.5 text-sm font-bold text-[#0F3D2E] dark:border-[#1E3A30] dark:text-[#E5C773]">
                        <span>
                          Total ({quote.nights} {quote.nights === 1 ? 'night' : 'nights'})
                        </span>
                        <span className="font-mono text-base tabular-nums">
                          {formatKes(quote.totalAmountKes)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="py-4 text-xs text-[#52615A] dark:text-[#A7B8B0]">
                      Select check-in and check-out dates to see your exact stay total.
                    </p>
                  )}
                </div>

                <div className="mt-4 rounded-xl border border-[#8D6B1D]/40 bg-[#F9F2DF]/60 p-3.5 dark:border-[#C69C3A]/50 dark:bg-[#3A2E11]/40">
                  <div className="text-xs font-semibold text-[#8D6B1D] dark:text-[#F1D58A]">
                    2-hour hold · Pending confirmation
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#52615A] dark:text-[#D9C79B]">
                    Your dates are held for 2 hours and become confirmed once approved by our host or once your payment is verified.
                  </p>
                </div>
              </div>

              <div className="mt-6">
                {submitError && (
                  <p className="mb-3 rounded-lg bg-[#FEE2E2] p-2.5 text-xs text-[#991B1B] dark:bg-[#3B1515] dark:text-[#FCA5A5]">
                    {submitError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={submitting || quoteLoading || !quote?.available}
                  className="inline-flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[#C69C3A] px-5 py-3 text-sm font-semibold text-[#0A291F] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#AE8629] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Request Booking (2-hr Hold)'}
                </button>
                <p className="mt-2 text-center text-[11px] text-[#52615A] dark:text-[#A7B8B0]">
                  Free cancellation up to {settings.freeCancellationHours} hours before check-in.
                </p>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
