import { useEffect, useState } from 'react';
import { Check, Download, EyeOff, Star, Trash2 } from 'lucide-react';
import type { GuestReview, GuestSummary, NotificationLogItem, PaymentRecord } from '../../types';
import { authFetch } from '../../lib/firebase';
import {
  formatKes,
  formatPhoneDisplay,
  formatShortDate,
  getTodayIsoLocal,
} from '../../lib/format';

export function AdminRecords() {
  const [tab, setTab] = useState<'payments' | 'guests' | 'notifications' | 'reviews'>('payments');
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [guests, setGuests] = useState<GuestSummary[]>([]);
  const [notifications, setNotifications] = useState<NotificationLogItem[]>([]);
  const [reviews, setReviews] = useState<GuestReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([
      authFetch('/api/admin/payments').then((r) => r.json()),
      authFetch('/api/admin/guests').then((r) => r.json()),
      authFetch('/api/admin/notifications').then((r) => r.json()),
      authFetch('/api/admin/reviews').then((r) => r.json()),
    ])
      .then(([pData, gData, nData, rData]) => {
        if (cancelled) return;
        setPayments(pData.payments ?? []);
        setGuests(gData.guests ?? []);
        setNotifications(nData.notifications ?? []);
        setReviews(rData.reviews ?? []);
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load records.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setError('');
    window.setTimeout(() => setNotice(''), 3500);
  };

  const handleToggleReview = async (review: GuestReview, nextApproved: boolean) => {
    try {
      const res = await authFetch(`/api/admin/reviews/${review.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isApproved: nextApproved }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update review.');
      setReviews((prev) =>
        prev.map((r) => (r.id === review.id ? { ...r, isApproved: nextApproved } : r)),
      );
      flashNotice(nextApproved ? 'Review approved and now visible publicly.' : 'Review hidden from public site.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update review.');
    }
  };

  const handleDeleteReview = async (review: GuestReview) => {
    try {
      const res = await authFetch(`/api/admin/reviews/${review.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete review.');
      setReviews((prev) => prev.filter((r) => r.id !== review.id));
      flashNotice('Review deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete review.');
    }
  };

  const exportPaymentsCsv = async () => {
    const res = await authFetch('/api/admin/export/payments.csv');
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sondeep-payments-${getTodayIsoLocal()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0F3D2E]">
            Payments, Guests & Notifications
          </h2>
          <p className="text-xs text-[#52615A]">
            Payment records, guest history, and SMS/email delivery audit.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void exportPaymentsCsv()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DDE3DF] bg-white px-3.5 text-xs font-medium text-[#0F3D2E] hover:bg-[#F4F7F5]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export Payments CSV</span>
        </button>
      </div>

      <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[#F4F7F5] p-1">
        {(
          [
            { id: 'payments', label: `Payments (${payments.length})` },
            { id: 'guests', label: `Guests (${guests.length})` },
            { id: 'notifications', label: `Messages (${notifications.length})` },
            {
              id: 'reviews',
              label: `Reviews (${reviews.filter((r) => !r.isApproved).length > 0 ? `${reviews.filter((r) => !r.isApproved).length} pending` : reviews.length})`,
            },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === t.id ? 'bg-white text-[#0F3D2E] shadow-xs' : 'text-[#52615A] hover:text-[#0F3D2E]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {notice && <div className="rounded-lg bg-[#E8F0EC] px-4 py-2.5 text-xs font-medium text-[#0F3D2E]">{notice}</div>}
      {error && <div className="rounded-lg bg-[#FEE2E2] px-4 py-2.5 text-xs text-[#991B1B]">{error}</div>}

      <div className="overflow-x-auto rounded-xl border border-[#DDE3DF] bg-white">
        {loading ? (
          <div className="h-44 animate-pulse bg-[#F7F8F6]" />
        ) : tab === 'payments' ? (
          payments.length === 0 ? (
            <p className="px-6 py-10 text-center text-xs text-[#52615A]">
              No payment transactions recorded yet.
            </p>
          ) : (
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="border-b border-[#DDE3DF] bg-[#F7F8F6] text-[11px] font-semibold text-[#52615A]">
                <tr>
                  <th className="px-4 py-3">Booking</th>
                  <th className="px-4 py-3">Guest</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Receipt / Ref</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE3DF]/70">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono font-medium text-[#0F3D2E] tabular-nums">
                      {p.bookingReference}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#18241E]">{p.guestName}</div>
                      <div className="text-[11px] text-[#52615A]">{p.unitName}</div>
                    </td>
                    <td className="px-4 py-3 text-[#52615A]">{p.method.replace('_', ' ')}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 font-medium ${
                          p.status === 'verified_paid'
                            ? 'bg-[#E8F0EC] text-[#0F3D2E]'
                            : p.status === 'failed'
                              ? 'bg-[#FEE2E2] text-[#991B1B]'
                              : 'bg-[#F9F2DF] text-[#8D6B1D]'
                        }`}
                      >
                        {p.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#52615A]">
                      {p.mpesaReceiptNumber || p.checkoutRequestId || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#0F3D2E] tabular-nums">
                      {formatKes(p.amountKes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : tab === 'guests' ? (
          guests.length === 0 ? (
            <p className="px-6 py-10 text-center text-xs text-[#52615A]">
              No guest records yet.
            </p>
          ) : (
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-[#DDE3DF] bg-[#F7F8F6] text-[11px] font-semibold text-[#52615A]">
                <tr>
                  <th className="px-4 py-3">Guest</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Last Unit</th>
                  <th className="px-4 py-3">Last Check-in</th>
                  <th className="px-4 py-3 text-right">Stays</th>
                  <th className="px-4 py-3 text-right">Paid Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE3DF]/70">
                {guests.map((g) => (
                  <tr key={g.phone}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#18241E]">{g.name}</div>
                      {g.email && <div className="text-[11px] text-[#52615A]">{g.email}</div>}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#52615A] tabular-nums">
                      {formatPhoneDisplay(g.phone)}
                    </td>
                    <td className="px-4 py-3 text-[#52615A]">{g.lastUnitName}</td>
                    <td className="px-4 py-3 text-[#52615A] tabular-nums">
                      {formatShortDate(g.lastCheckIn)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{g.totalStays}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#0F3D2E] tabular-nums">
                      {formatKes(g.totalSpentKes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : tab === 'reviews' ? (
          reviews.length === 0 ? (
            <p className="px-6 py-10 text-center text-xs text-[#52615A]">
              No guest reviews submitted yet.
            </p>
          ) : (
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="border-b border-[#DDE3DF] bg-[#F7F8F6] text-[11px] font-semibold text-[#52615A]">
                <tr>
                  <th className="px-4 py-3">Guest & Unit</th>
                  <th className="px-4 py-3">Rating</th>
                  <th className="px-4 py-3">Comment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE3DF]/70">
                {reviews.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 align-top">
                      <div className="font-semibold text-[#18241E]">{r.guestName}</div>
                      <div className="text-[11px] text-[#52615A]">
                        {r.unitName}
                        {r.stayLabel ? ` · ${r.stayLabel}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5 text-[#8D6B1D]">
                        <Star className="h-3.5 w-3.5 fill-[#C69C3A] text-[#C69C3A]" />
                        <span className="font-mono font-semibold tabular-nums">{r.rating}</span>
                      </span>
                    </td>
                    <td className="max-w-sm px-4 py-3 align-top text-[#18241E]">{r.comment}</td>
                    <td className="px-4 py-3 align-top">
                      <span
                        className={`rounded px-2 py-0.5 font-medium ${
                          r.isApproved
                            ? 'bg-[#E8F0EC] text-[#0F3D2E]'
                            : 'bg-[#F9F2DF] text-[#8D6B1D]'
                        }`}
                      >
                        {r.isApproved ? 'Published' : 'Pending approval'}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="flex items-center justify-end gap-1">
                        {r.isApproved ? (
                          <button
                            type="button"
                            title="Hide from public site"
                            onClick={() => void handleToggleReview(r, false)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DDE3DF] text-[#52615A] hover:bg-[#F4F7F5]"
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            title="Approve & publish review"
                            onClick={() => void handleToggleReview(r, true)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#0F3D2E] bg-[#E8F0EC] text-[#0F3D2E] hover:bg-[#0F3D2E] hover:text-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          title="Delete review"
                          onClick={() => void handleDeleteReview(r)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DDE3DF] text-[#991B1B] hover:bg-[#FEE2E2]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : notifications.length === 0 ? (
          <p className="px-6 py-10 text-center text-xs text-[#52615A]">
            No SMS or email notifications dispatched yet.
          </p>
        ) : (
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-[#DDE3DF] bg-[#F7F8F6] text-[11px] font-semibold text-[#52615A]">
              <tr>
                <th className="px-4 py-3">Booking</th>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDE3DF]/70">
              {notifications.map((n) => (
                <tr key={n.id}>
                  <td className="px-4 py-3 font-mono text-[#0F3D2E] tabular-nums">
                    {n.bookingReference || '—'}
                  </td>
                  <td className="px-4 py-3 uppercase text-[#52615A]">{n.channel}</td>
                  <td className="px-4 py-3 text-[#18241E]">{n.recipient}</td>
                  <td className="px-4 py-3 text-[#52615A]">{n.eventType.replace('_', ' ')}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded px-2 py-0.5 font-medium ${
                        n.status === 'sent'
                          ? 'bg-[#E8F0EC] text-[#0F3D2E]'
                          : n.status === 'failed'
                            ? 'bg-[#FEE2E2] text-[#991B1B]'
                            : 'bg-[#F9F2DF] text-[#8D6B1D]'
                      }`}
                    >
                      {n.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[11px] text-[#52615A]">{n.providerNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
