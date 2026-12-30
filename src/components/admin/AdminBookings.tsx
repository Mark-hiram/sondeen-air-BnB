import { useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  Plus,
  Printer,
  Send,
  Wallet,
  X,
} from 'lucide-react';
import type { BookingRecord, PropertySettings, Unit } from '../../types';
import { authFetch } from '../../lib/firebase';
import {
  addDaysIso,
  bookingStatusTone,
  formatBookingStatusLabel,
  formatDateTimeEat,
  formatKes,
  formatPaymentStatusLabel,
  formatPhoneDisplay,
  formatShortDate,
  formatTime12h,
  getTodayIsoLocal,
  paymentStatusTone,
} from '../../lib/format';

interface AdminBookingsProps {
  bookings: BookingRecord[];
  units: Unit[];
  settings: PropertySettings;
  onRefresh: () => Promise<void>;
  onOpenReceipt: (booking: BookingRecord) => void;
}

export function AdminBookings({
  bookings,
  units,
  settings,
  onRefresh,
  onOpenReceipt,
}: AdminBookingsProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  // Create Walk-in state
  const [showCreate, setShowCreate] = useState(false);
  const today = getTodayIsoLocal();
  const [newUnitId, setNewUnitId] = useState<number>(units[0]?.id ?? 0);
  const [newGuestName, setNewGuestName] = useState('');
  const [newGuestPhone, setNewGuestPhone] = useState('');
  const [newGuestEmail, setNewGuestEmail] = useState('');
  const [newCheckIn, setNewCheckIn] = useState(today);
  const [newCheckOut, setNewCheckOut] = useState(addDaysIso(today, 1));
  const [newCheckInTime, setNewCheckInTime] = useState(settings.defaultCheckInTime);
  const [newCheckOutTime, setNewCheckOutTime] = useState(settings.defaultCheckOutTime);
  const [newGuests, setNewGuests] = useState(1);
  const [newPaymentMethod, setNewPaymentMethod] = useState<'pay_on_arrival' | 'cash' | 'mpesa' | 'bank'>('pay_on_arrival');
  const [newMarkPaid, setNewMarkPaid] = useState(false);
  const [newNotes, setNewNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit booking state (including custom check-in / check-out times per customer)
  const [editing, setEditing] = useState<BookingRecord | null>(null);
  const [editUnitId, setEditUnitId] = useState<number>(0);
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [editCheckInTime, setEditCheckInTime] = useState('');
  const [editCheckOutTime, setEditCheckOutTime] = useState('');
  const [editGuests, setEditGuests] = useState(1);
  const [editStatus, setEditStatus] = useState<BookingRecord['status']>('confirmed');
  const [editCancelStatus, setEditCancelStatus] = useState<BookingRecord['cancellationStatus']>('none');
  const [editNotes, setEditNotes] = useState('');

  // Record payment modal
  const [payingBooking, setPayingBooking] = useState<BookingRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'mpesa_paybill' | 'bank'>('cash');
  const [payReceipt, setPayReceipt] = useState('');

  const showNotice = (msg: string) => {
    setToast(msg);
    setError('');
    window.setTimeout(() => setToast(''), 4000);
  };

  const filtered = bookings.filter((b) => {
    if (statusFilter === 'cancellation_requested') {
      if (b.cancellationStatus !== 'requested') return false;
    } else if (statusFilter !== 'all' && b.status !== statusFilter) {
      return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${b.reference} ${b.guestName} ${b.guestPhone} ${b.unitName ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const openEditModal = (b: BookingRecord) => {
    setEditing(b);
    setEditUnitId(b.unitId);
    setEditCheckIn(b.checkIn);
    setEditCheckOut(b.checkOut);
    setEditCheckInTime(b.customCheckInTime);
    setEditCheckOutTime(b.customCheckOutTime);
    setEditGuests(b.guestCount);
    setEditStatus(b.status);
    setEditCancelStatus(b.cancellationStatus);
    setEditNotes(b.notes ?? '');
  };

  const handleCreateWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await authFetch('/api/admin/bookings', {
        method: 'POST',
        body: JSON.stringify({
          unitId: newUnitId || units[0]?.id,
          guestName: newGuestName.trim(),
          guestPhone: newGuestPhone.trim(),
          guestEmail: newGuestEmail.trim(),
          checkIn: newCheckIn,
          checkOut: newCheckOut,
          customCheckInTime: newCheckInTime,
          customCheckOutTime: newCheckOutTime,
          guestCount: newGuests,
          paymentMethod: newPaymentMethod,
          markPaidNow: newMarkPaid,
          status: 'confirmed',
          notes: newNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create walk-in booking.');
      setShowCreate(false);
      setNewGuestName('');
      setNewGuestPhone('');
      setNewGuestEmail('');
      setNewNotes('');
      setNewMarkPaid(false);
      showNotice(`Walk-in booking ${data.booking.reference} created.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save booking.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError('');
    try {
      const res = await authFetch(`/api/admin/bookings/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          unitId: editUnitId,
          checkIn: editCheckIn,
          checkOut: editCheckOut,
          customCheckInTime: editCheckInTime,
          customCheckOutTime: editCheckOutTime,
          guestCount: editGuests,
          status: editStatus,
          cancellationStatus: editCancelStatus,
          notes: editNotes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update booking.');
      setEditing(null);
      showNotice(`Updated ${data.booking.reference} successfully.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update booking.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingBooking) return;
    setSaving(true);
    setError('');
    try {
      const res = await authFetch(`/api/admin/bookings/${payingBooking.id}/record-payment`, {
        method: 'POST',
        body: JSON.stringify({
          amountKes: Number(payAmount),
          method: payMethod,
          mpesaReceiptNumber: payReceipt.trim() || undefined,
          confirmBooking: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record payment.');
      setPayingBooking(null);
      setPayReceipt('');
      showNotice('Payment recorded and booking updated.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (b: BookingRecord, status: BookingRecord['status'], cancelStatus?: BookingRecord['cancellationStatus']) => {
    try {
      const res = await authFetch(`/api/admin/bookings/${b.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(cancelStatus ? { cancellationStatus: cancelStatus } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update status.');
      showNotice(`${b.reference} marked as ${formatBookingStatusLabel(status)}.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleResendNotification = async (b: BookingRecord) => {
    try {
      const res = await authFetch(`/api/admin/bookings/${b.id}/send-confirmation`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Could not send confirmation.');
      showNotice(`Confirmation notification logged for ${b.reference}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send confirmation.');
    }
  };

  const handleCsvDownload = async () => {
    try {
      const res = await authFetch('/api/admin/export/bookings.csv');
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sondeep-bookings-${today}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Unable to export CSV.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0F3D2E]">Bookings</h2>
          <p className="text-xs text-[#52615A]">
            Manage online stays, walk-ins, custom check-in/out times, and payments.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleCsvDownload()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DDE3DF] bg-white px-3.5 text-xs font-medium text-[#0F3D2E] hover:bg-[#F4F7F5]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setNewUnitId(units[0]?.id ?? 0);
              setNewCheckInTime(settings.defaultCheckInTime);
              setNewCheckOutTime(settings.defaultCheckOutTime);
              setShowCreate(true);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F3D2E] px-4 text-xs font-semibold text-white hover:bg-[#164E3B]"
          >
            <Plus className="h-4 w-4" />
            <span>New Walk-in</span>
          </button>
        </div>
      </div>

      {toast && <div className="rounded-lg bg-[#E8F0EC] px-4 py-2.5 text-xs font-medium text-[#0F3D2E]">{toast}</div>}
      {error && <div className="rounded-lg bg-[#FEE2E2] px-4 py-2.5 text-xs font-medium text-[#991B1B]">{error}</div>}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search ref, guest, phone, unit..."
          className="h-10 flex-1 rounded-lg border border-[#DDE3DF] bg-white px-3 text-sm focus:border-[#0F3D2E] focus:outline-none"
        />
        <div className="flex flex-wrap gap-1 rounded-lg bg-[#F4F7F5] p-1">
          {[
            { id: 'all', label: 'All' },
            { id: 'confirmed', label: 'Confirmed' },
            { id: 'pending_payment', label: 'Pending' },
            { id: 'checked_in', label: 'In-house' },
            { id: 'cancellation_requested', label: 'Cancel Requests' },
            { id: 'cancelled', label: 'Cancelled' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === tab.id
                  ? 'bg-white text-[#0F3D2E] shadow-xs'
                  : 'text-[#52615A] hover:text-[#0F3D2E]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#DDE3DF] bg-white">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#18241E]">No bookings match this filter yet.</p>
            <p className="mt-1 text-xs text-[#52615A]">
              New online reservations and walk-ins will appear here automatically.
            </p>
          </div>
        ) : (
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-[#DDE3DF] bg-[#F7F8F6] text-[11px] font-semibold text-[#52615A]">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Guest</th>
                <th className="px-4 py-3">Unit</th>
                <th className="px-4 py-3">Stay & Custom Times</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDE3DF]/70">
              {filtered.map((b) => (
                <tr key={b.id} className="hover:bg-[#F7F8F6]/70">
                  <td className="px-4 py-3 align-top">
                    <div className="font-mono font-semibold text-[#0F3D2E] tabular-nums">
                      {b.reference}
                    </div>
                    <div className="text-[11px] text-[#52615A]">
                      {b.source === 'walk_in' ? 'Walk-in' : 'Online'}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="font-semibold text-[#18241E]">{b.guestName}</div>
                    <div className="text-[11px] text-[#52615A] tabular-nums">
                      {formatPhoneDisplay(b.guestPhone)}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top text-[#18241E]">
                    <div>{b.unitName}</div>
                    <div className="text-[11px] text-[#52615A]">{b.guestCount} guests</div>
                  </td>
                  <td className="px-4 py-3 align-top tabular-nums">
                    <div className="text-[#18241E]">
                      {formatShortDate(b.checkIn)} → {formatShortDate(b.checkOut)}
                    </div>
                    <div className="text-[11px] text-[#52615A]">
                      In {formatTime12h(b.customCheckInTime)} · Out {formatTime12h(b.customCheckOutTime)}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="flex flex-col items-start gap-1">
                      <span className={`rounded px-2 py-0.5 font-medium ${bookingStatusTone(b.status)}`}>
                        {formatBookingStatusLabel(b.status)}
                      </span>
                      <span className={`rounded px-2 py-0.5 font-medium ${paymentStatusTone(b.paymentStatus)}`}>
                        {formatPaymentStatusLabel(b.paymentStatus)}
                      </span>
                      {b.status === 'pending_payment' && b.holdExpiresAt && (
                        <span className="text-[11px] font-medium text-[#8D6B1D]">
                          Expires {formatDateTimeEat(b.holdExpiresAt)}
                        </span>
                      )}
                      {b.cancellationStatus === 'requested' && (
                        <span className="text-[11px] font-medium text-[#991B1B]">
                          Cancel requested
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top text-right font-mono font-semibold text-[#0F3D2E] tabular-nums">
                    {formatKes(b.totalAmountKes)}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        title="Edit booking & custom times"
                        onClick={() => openEditModal(b)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DDE3DF] text-[#0F3D2E] hover:bg-[#E8F0EC]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {b.paymentStatus !== 'paid' && b.status !== 'cancelled' && (
                        <button
                          type="button"
                          title="Record payment"
                          onClick={() => {
                            setPayingBooking(b);
                            setPayAmount(String(b.totalAmountKes));
                            setPayMethod('cash');
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DDE3DF] text-[#0F3D2E] hover:bg-[#E8F0EC]"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {b.status === 'pending_payment' && (
                        <button
                          type="button"
                          title="Approve & confirm booking"
                          onClick={() => void handleQuickStatus(b, 'confirmed')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#0F3D2E] bg-[#E8F0EC] text-[#0F3D2E] hover:bg-[#0F3D2E] hover:text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {b.status === 'confirmed' && (
                        <button
                          type="button"
                          title="Check in guest"
                          onClick={() => void handleQuickStatus(b, 'checked_in')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DDE3DF] text-[#0F3D2E] hover:bg-[#E8F0EC]"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Resend SMS/Email confirmation"
                        onClick={() => void handleResendNotification(b)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DDE3DF] text-[#52615A] hover:bg-[#F4F7F5]"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Print receipt"
                        onClick={() => onOpenReceipt(b)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DDE3DF] text-[#52615A] hover:bg-[#F4F7F5]"
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Create Walk-In Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateWalkIn}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#DDE3DF] bg-white p-6 shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-[#0F3D2E]">
                New Walk-In Booking
              </h3>
              <button type="button" onClick={() => setShowCreate(false)} className="p-1 text-[#52615A]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Unit</label>
                <select
                  value={newUnitId}
                  onChange={(e) => setNewUnitId(Number(e.target.value))}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] bg-white px-3 text-sm"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} — {formatKes(u.baseRateKes)}/night
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Guest Name</label>
                <input
                  required
                  value={newGuestName}
                  onChange={(e) => setNewGuestName(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Phone</label>
                <input
                  required
                  value={newGuestPhone}
                  onChange={(e) => setNewGuestPhone(e.target.value)}
                  placeholder="0712 345 678"
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Guests</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={newGuests}
                  onChange={(e) => setNewGuests(Number(e.target.value))}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Check-in Date</label>
                <input
                  type="date"
                  required
                  value={newCheckIn}
                  onChange={(e) => setNewCheckIn(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Check-out Date</label>
                <input
                  type="date"
                  required
                  value={newCheckOut}
                  onChange={(e) => setNewCheckOut(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Check-in Time</label>
                <input
                  type="time"
                  required
                  value={newCheckInTime}
                  onChange={(e) => setNewCheckInTime(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Check-out Time</label>
                <input
                  type="time"
                  required
                  value={newCheckOutTime}
                  onChange={(e) => setNewCheckOutTime(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Email (optional)</label>
                <input
                  type="email"
                  value={newGuestEmail}
                  onChange={(e) => setNewGuestEmail(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Payment Method</label>
                <select
                  value={newPaymentMethod}
                  onChange={(e) => setNewPaymentMethod(e.target.value as typeof newPaymentMethod)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] bg-white px-3 text-sm"
                >
                  <option value="pay_on_arrival">Pay on arrival</option>
                  <option value="cash">Cash</option>
                  <option value="mpesa">M-Pesa</option>
                  <option value="bank">Bank transfer</option>
                </select>
              </div>
              <label className="flex items-center gap-2 pt-5 text-xs font-medium text-[#18241E]">
                <input
                  type="checkbox"
                  checked={newMarkPaid}
                  onChange={(e) => setNewMarkPaid(e.target.checked)}
                  className="h-4 w-4 accent-[#0F3D2E]"
                />
                Mark paid now
              </label>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Notes</label>
                <input
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Special check-in arrangement"
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="h-10 rounded-lg border border-[#DDE3DF] px-4 text-xs font-medium text-[#52615A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 rounded-lg bg-[#0F3D2E] px-5 text-xs font-semibold text-white hover:bg-[#164E3B] disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Create Booking'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Booking Modal (with per-customer check-in/out times!) */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveEdit}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#DDE3DF] bg-white p-6 shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#0F3D2E]">
                  Edit {editing.reference}
                </h3>
                <p className="text-xs text-[#52615A]">{editing.guestName}</p>
              </div>
              <button type="button" onClick={() => setEditing(null)} className="p-1 text-[#52615A]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Unit</label>
                <select
                  value={editUnitId}
                  onChange={(e) => setEditUnitId(Number(e.target.value))}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] bg-white px-3 text-sm"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Check-in Date</label>
                <input
                  type="date"
                  required
                  value={editCheckIn}
                  onChange={(e) => setEditCheckIn(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Check-out Date</label>
                <input
                  type="date"
                  required
                  value={editCheckOut}
                  onChange={(e) => setEditCheckOut(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F3D2E]">
                  Customer Check-in Time
                </label>
                <input
                  type="time"
                  required
                  value={editCheckInTime}
                  onChange={(e) => setEditCheckInTime(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#0F3D2E]/40 px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F3D2E]">
                  Customer Check-out Time
                </label>
                <input
                  type="time"
                  required
                  value={editCheckOutTime}
                  onChange={(e) => setEditCheckOutTime(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#0F3D2E]/40 px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as BookingRecord['status'])}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] bg-white px-3 text-sm"
                >
                  <option value="confirmed">Confirmed</option>
                  <option value="checked_in">Checked in</option>
                  <option value="checked_out">Checked out</option>
                  <option value="pending_payment">Pending payment</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="expired">Expired</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Cancellation Review</label>
                <select
                  value={editCancelStatus}
                  onChange={(e) =>
                    setEditCancelStatus(e.target.value as BookingRecord['cancellationStatus'])
                  }
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] bg-white px-3 text-sm"
                >
                  <option value="none">None</option>
                  <option value="requested">Requested</option>
                  <option value="approved">Approved</option>
                  <option value="declined">Declined</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Guests</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={editGuests}
                  onChange={(e) => setEditGuests(Number(e.target.value))}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Notes</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-lg border border-[#DDE3DF] p-2.5 text-sm"
                />
              </div>
            </div>
            <p className="mt-2 text-[11px] text-[#52615A]">
              Changing dates or unit recalculates total price on the server automatically. Changing times notifies the guest.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="h-10 rounded-lg border border-[#DDE3DF] px-4 text-xs font-medium text-[#52615A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 rounded-lg bg-[#0F3D2E] px-5 text-xs font-semibold text-white hover:bg-[#164E3B] disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Payment Modal */}
      {payingBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleRecordPayment}
            className="w-full max-w-md rounded-2xl border border-[#DDE3DF] bg-white p-6 shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#0F3D2E]">
                Record Payment — {payingBooking.reference}
              </h3>
              <button type="button" onClick={() => setPayingBooking(null)} className="p-1 text-[#52615A]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Amount Received (KES)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 font-mono text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] bg-white px-3 text-sm"
                >
                  <option value="cash">Cash on arrival</option>
                  <option value="mpesa_paybill">M-Pesa Paybill / Till</option>
                  <option value="bank">Bank transfer</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  M-Pesa / Receipt Code <span className="text-[#52615A]">(optional)</span>
                </label>
                <input
                  value={payReceipt}
                  onChange={(e) => setPayReceipt(e.target.value.toUpperCase())}
                  placeholder="e.g. UBA7K912XY"
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 font-mono text-sm uppercase"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayingBooking(null)}
                className="h-10 rounded-lg border border-[#DDE3DF] px-4 text-xs font-medium text-[#52615A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 rounded-lg bg-[#0F3D2E] px-5 text-xs font-semibold text-white hover:bg-[#164E3B]"
              >
                {saving ? 'Recording...' : 'Save Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
