import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import type { BlockedDateRecord, BookingRecord, Unit } from '../../types';
import { authFetch } from '../../lib/firebase';
import { addDaysIso, formatShortDate, getTodayIsoLocal } from '../../lib/format';

interface AdminCalendarProps {
  onRefreshDashboard: () => Promise<void>;
}

export function AdminCalendar({ onRefreshDashboard }: AdminCalendarProps) {
  const today = getTodayIsoLocal();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [units, setUnits] = useState<Unit[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [blocks, setBlocks] = useState<BlockedDateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Manual block form
  const [blockUnitId, setBlockUnitId] = useState<number>(0);
  const [blockStart, setBlockStart] = useState(today);
  const [blockEnd, setBlockEnd] = useState(addDaysIso(today, 1));
  const [blockReason, setBlockReason] = useState('Maintenance');
  const [saving, setSaving] = useState(false);

  const loadCalendar = async (targetMonth: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch(`/api/admin/calendar?month=${encodeURIComponent(targetMonth)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load calendar.');
      setUnits(data.units ?? []);
      setBookings(data.bookings ?? []);
      setBlocks(data.blocks ?? []);
      if (!blockUnitId && data.units?.[0]?.id) {
        setBlockUnitId(data.units[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load calendar.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCalendar(month);
  }, [month]);

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonth(next.toISOString().slice(0, 7));
  };

  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monthLabel = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-KE', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const dayNumbers = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await authFetch('/api/admin/blocks', {
        method: 'POST',
        body: JSON.stringify({
          unitId: blockUnitId,
          startDate: blockStart,
          endDate: blockEnd,
          reason: blockReason.trim() || 'Maintenance',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not block dates.');
      setNotice('Dates blocked successfully.');
      await loadCalendar(month);
      await onRefreshDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to block dates.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnblock = async (id: number) => {
    try {
      const res = await authFetch(`/api/admin/blocks/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not remove block.');
      setNotice('Date block removed.');
      await loadCalendar(month);
      await onRefreshDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unblock dates.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0F3D2E]">
            Calendar & Date Blocking
          </h2>
          <p className="text-xs text-[#52615A]">
            View occupancy across all units and manually block dates for maintenance or owner stays.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DDE3DF] bg-white hover:bg-[#F4F7F5]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[140px] text-center text-sm font-semibold text-[#0F3D2E]">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DDE3DF] bg-white hover:bg-[#F4F7F5]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && <div className="rounded-lg bg-[#FEE2E2] px-4 py-2.5 text-xs text-[#991B1B]">{error}</div>}
      {notice && <div className="rounded-lg bg-[#E8F0EC] px-4 py-2.5 text-xs text-[#0F3D2E]">{notice}</div>}

      <div className="overflow-x-auto rounded-xl border border-[#DDE3DF] bg-white p-3">
        {loading ? (
          <div className="h-40 animate-pulse rounded-lg bg-[#F4F7F5]" />
        ) : (
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 min-w-[140px] bg-white px-3 py-2 text-left font-semibold text-[#0F3D2E]">
                  Unit
                </th>
                {dayNumbers.map((d) => {
                  const iso = `${month}-${String(d).padStart(2, '0')}`;
                  const isToday = iso === today;
                  return (
                    <th
                      key={d}
                      className={`min-w-[28px] px-0.5 py-2 text-center font-medium tabular-nums ${
                        isToday ? 'bg-[#F9F2DF] text-[#8D6B1D] font-bold' : 'text-[#52615A]'
                      }`}
                    >
                      {d}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDE3DF]">
              {units.map((u) => (
                <tr key={u.id}>
                  <td className="sticky left-0 z-10 bg-white px-3 py-2.5 font-semibold text-[#18241E]">
                    {u.name}
                  </td>
                  {dayNumbers.map((d) => {
                    const iso = `${month}-${String(d).padStart(2, '0')}`;
                    const bookingHit = bookings.find(
                      (b) => b.unitId === u.id && iso >= b.checkIn && iso < b.checkOut,
                    );
                    const blockHit = blocks.find(
                      (bl) => bl.unitId === u.id && iso >= bl.startDate && iso < bl.endDate,
                    );
                    let cellBg = 'bg-white';
                    let cellLabel = '';
                    let title = `${u.name} — ${iso}: Open`;

                    if (bookingHit) {
                      cellBg =
                        bookingHit.status === 'pending_payment'
                          ? 'bg-[#F9F2DF] text-[#8D6B1D]'
                          : 'bg-[#0F3D2E] text-white';
                      cellLabel = bookingHit.status === 'pending_payment' ? 'H' : 'B';
                      title = `${bookingHit.reference} (${bookingHit.guestName}) · ${bookingHit.checkIn} → ${bookingHit.checkOut}`;
                    } else if (blockHit) {
                      cellBg = 'bg-[#DDE3DF] text-[#52615A]';
                      cellLabel = 'X';
                      title = `Blocked: ${blockHit.reason}`;
                    }

                    return (
                      <td
                        key={d}
                        title={title}
                        className={`h-9 border-l border-[#F0F2F0] text-center font-semibold ${cellBg}`}
                      >
                        {cellLabel}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="mt-3 flex flex-wrap gap-4 border-t border-[#DDE3DF] pt-2.5 text-[11px] text-[#52615A]">
          <span>B = Booked (Confirmed / Checked in)</span>
          <span>·</span>
          <span>H = Pending Payment</span>
          <span>·</span>
          <span>X = Manually Blocked</span>
        </div>
      </div>

      {/* Block dates form + list */}
      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleAddBlock}
          className="rounded-xl border border-[#DDE3DF] bg-white p-5 lg:col-span-5"
        >
          <h3 className="text-sm font-semibold text-[#0F3D2E]">Block Dates Manually</h3>
          <div className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Unit</label>
              <select
                value={blockUnitId}
                onChange={(e) => setBlockUnitId(Number(e.target.value))}
                className="h-10 w-full rounded-lg border border-[#DDE3DF] bg-white px-3 text-sm"
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Start Date</label>
                <input
                  type="date"
                  required
                  value={blockStart}
                  onChange={(e) => setBlockStart(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">End Date (Check-out)</label>
                <input
                  type="date"
                  required
                  value={blockEnd}
                  onChange={(e) => setBlockEnd(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Reason</label>
              <input
                required
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                placeholder="Maintenance, deep cleaning, family stay"
                className="h-10 w-full rounded-lg border border-[#DDE3DF] px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="h-10 w-full rounded-lg bg-[#0F3D2E] text-xs font-semibold text-white hover:bg-[#164E3B] disabled:opacity-50"
            >
              {saving ? 'Blocking...' : 'Block Dates'}
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-[#DDE3DF] bg-white p-5 lg:col-span-7">
          <h3 className="text-sm font-semibold text-[#0F3D2E]">Active Blocks This Month</h3>
          {blocks.length === 0 ? (
            <p className="mt-4 text-xs text-[#52615A]">No manually blocked dates in {monthLabel}.</p>
          ) : (
            <div className="mt-3 divide-y divide-[#DDE3DF]">
              {blocks.map((bl) => (
                <div key={bl.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-[#18241E]">
                      {bl.unitName} · {bl.reason}
                    </div>
                    <div className="text-[#52615A] tabular-nums">
                      {formatShortDate(bl.startDate)} → {formatShortDate(bl.endDate)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleUnblock(bl.id)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DDE3DF] text-[#991B1B] hover:bg-[#FEE2E2]"
                    title="Unblock dates"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
