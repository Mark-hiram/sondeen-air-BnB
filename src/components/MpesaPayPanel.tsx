import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Smartphone } from 'lucide-react';
import type { BookingRecord } from '../types';
import { formatDateTimeEat, formatKes } from '../lib/format';

interface MpesaPayPanelProps {
  booking: BookingRecord;
  bookingPhone: string;
  mpesaConfigured: boolean;
  mpesaEnv?: 'sandbox' | 'production';
  onBookingUpdated: (booking: BookingRecord) => void;
}

export function MpesaPayPanel({
  booking,
  bookingPhone,
  mpesaConfigured,
  mpesaEnv = 'sandbox',
  onBookingUpdated,
}: MpesaPayPanelProps) {
  const [mpesaPhone, setMpesaPhone] = useState(bookingPhone || booking.guestPhone);
  const [sending, setSending] = useState(false);
  const [polling, setPolling] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');
  const [checkoutRequestId, setCheckoutRequestId] = useState<string | null>(null);

  useEffect(() => {
    if (!checkoutRequestId || !polling) return;
    let cancelled = false;
    let attempts = 0;

    const timer = window.setInterval(async () => {
      attempts += 1;
      try {
        const res = await fetch(
          `/api/public/bookings/${encodeURIComponent(booking.reference)}/payment-status?phone=${encodeURIComponent(bookingPhone || booking.guestPhone)}`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          booking?: BookingRecord;
          latestPayment?: {
            status: string;
            mpesaReceiptNumber?: string | null;
            resultDesc?: string | null;
          } | null;
        };
        if (cancelled) return;

        if (data.booking) {
          onBookingUpdated(data.booking);
        }

        const latest = data.latestPayment;
        if (data.booking?.paymentStatus === 'paid' || latest?.status === 'verified_paid') {
          setPolling(false);
          setStatusMessage(
            latest?.mpesaReceiptNumber
              ? `Payment verified (${latest.mpesaReceiptNumber}). Your booking is confirmed!`
              : 'Payment verified. Your booking is confirmed!',
          );
          window.clearInterval(timer);
        } else if (latest?.status === 'failed') {
          setPolling(false);
          setError(latest.resultDesc || 'Payment was cancelled or could not be verified. You can try again.');
          window.clearInterval(timer);
        } else if (attempts >= 24) {
          // Stop polling after ~2 minutes; guest can still refresh from LookupSection
          setPolling(false);
          setStatusMessage('Still waiting for M-Pesa confirmation. Check your booking status again shortly.');
          window.clearInterval(timer);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [checkoutRequestId, polling, booking.reference, booking.guestPhone, bookingPhone, onBookingUpdated]);

  if (booking.paymentStatus === 'paid' || booking.status === 'cancelled' || booking.status === 'expired') {
    return null;
  }

  if (!mpesaConfigured) {
    return (
      <div className="mt-4 rounded-xl border border-[#DDE3DF] bg-white p-4 text-xs text-[#52615A] dark:border-[#24463A] dark:bg-[#0D1E18] dark:text-[#A7B8B0]">
        <div className="flex items-center gap-2 font-semibold text-[#0F3D2E] dark:text-[#E5C773]">
          <Smartphone className="h-4 w-4" />
          <span>M-Pesa STK Push ({mpesaEnv})</span>
        </div>
        <p className="mt-1">
          Online M-Pesa checkout is awaiting server Daraja API keys. Your dates are held for 2 hours — call or WhatsApp our host to complete confirmation.
        </p>
      </div>
    );
  }

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');
    setSending(true);
    try {
      const res = await fetch(
        `/api/public/bookings/${encodeURIComponent(booking.reference)}/mpesa/stk-push`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookingPhone: bookingPhone || booking.guestPhone,
            phone: mpesaPhone.trim(),
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not start M-Pesa payment.');
      }

      setCheckoutRequestId(data.checkoutRequestId as string);
      setPolling(true);
      const holdNote = data.holdExpiresAt
        ? ` Hold protected until ${formatDateTimeEat(data.holdExpiresAt as string)}.`
        : '';
      setStatusMessage(
        `${data.message || 'Check your phone to enter your M-Pesa PIN.'}${holdNote}`,
      );
      if (data.holdExpiresAt) {
        onBookingUpdated({
          ...booking,
          paymentStatus: 'pending',
          holdExpiresAt: data.holdExpiresAt as string,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send STK Push prompt.');
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      onSubmit={handlePay}
      className="mt-4 rounded-xl border border-[#0F3D2E]/25 bg-white p-4 dark:border-[#C69C3A]/40 dark:bg-[#0D1E18]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F3D2E] dark:text-[#E5C773]">
          <Smartphone className="h-4 w-4" />
          <span>Pay with M-Pesa STK Push</span>
        </div>
        {mpesaEnv === 'sandbox' && (
          <span className="rounded bg-[#F9F2DF] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#8D6B1D] dark:bg-[#3A2E11] dark:text-[#F1D58A]">
            Sandbox
          </span>
        )}
      </div>
      <p className="mt-1 text-[11px] text-[#52615A] dark:text-[#A7B8B0]">
        Confirm immediately by paying <strong className="font-mono">{formatKes(booking.totalAmountKes)}</strong> via M-Pesa. Your hold is automatically extended while payment is in progress.
      </p>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="tel"
          required
          value={mpesaPhone}
          onChange={(e) => setMpesaPhone(e.target.value)}
          placeholder="0712 345 678"
          className="h-10 flex-1 rounded-lg border border-[#DDE3DF] bg-white px-3 text-sm tabular-nums focus:border-[#0F3D2E] focus:outline-none dark:border-[#24463A] dark:bg-[#081410] dark:text-[#E8F0EC] dark:focus:border-[#C69C3A]"
        />
        <button
          type="submit"
          disabled={sending || polling}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0F3D2E] px-4 text-xs font-semibold text-white hover:bg-[#164E3B] disabled:opacity-50 dark:bg-[#C69C3A] dark:text-[#0A291F] dark:hover:bg-[#D8B55B]"
        >
          {(sending || polling) && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>{sending ? 'Sending...' : polling ? 'Verifying...' : 'Send M-Pesa Prompt'}</span>
        </button>
      </div>

      {statusMessage && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-[#E8F0EC] p-2.5 text-xs text-[#0F3D2E] dark:bg-[#133529] dark:text-[#A7E3C6]">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}
      {error && (
        <p className="mt-3 rounded-lg bg-[#FEE2E2] p-2.5 text-xs text-[#991B1B] dark:bg-[#3B1515] dark:text-[#FCA5A5]">
          {error}
        </p>
      )}
    </form>
  );
}
