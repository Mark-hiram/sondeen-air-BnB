import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { DateRangeItem } from '../types';
import { getTodayIsoLocal } from '../lib/format';

interface AvailabilityCalendarProps {
  unavailable: DateRangeItem[];
  selectedCheckIn?: string;
  selectedCheckOut?: string;
  onSelectDate?: (isoDate: string) => void;
  compact?: boolean;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function buildMonthDays(year: number, monthIndex: number) {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const startWeekday = firstDay.getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: Array<{ iso: string | null; day: number | null }> = [];

  for (let i = 0; i < startWeekday; i++) {
    cells.push({ iso: null, day: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const m = String(monthIndex + 1).padStart(2, '0');
    const dayStr = String(d).padStart(2, '0');
    cells.push({ iso: `${year}-${m}-${dayStr}`, day: d });
  }
  return cells;
}

export function AvailabilityCalendar({
  unavailable,
  selectedCheckIn,
  selectedCheckOut,
  onSelectDate,
  compact = false,
}: AvailabilityCalendarProps) {
  const today = getTodayIsoLocal();
  const [monthOffset, setMonthOffset] = useState(0);

  const viewDate = useMemo(() => {
    const [y, m] = today.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 + monthOffset, 1));
  }, [today, monthOffset]);

  const year = viewDate.getUTCFullYear();
  const monthIndex = viewDate.getUTCMonth();
  const monthLabel = viewDate.toLocaleDateString('en-KE', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const cells = useMemo(() => buildMonthDays(year, monthIndex), [year, monthIndex]);

  // A night date `iso` is occupied if range.startDate <= iso < range.endDate.
  // Therefore, check-out day (range.endDate) is FREE for the next guest's check-in!
  const getDayStatus = (iso: string) => {
    if (iso < today) return 'past' as const;
    const hit = unavailable.find((r) => iso >= r.startDate && iso < r.endDate);
    if (!hit) return 'available' as const;
    return hit.kind;
  };

  const isSelectedEdge = (iso: string) => iso === selectedCheckIn || iso === selectedCheckOut;
  const isInSelectedRange = (iso: string) =>
    Boolean(selectedCheckIn && selectedCheckOut && iso > selectedCheckIn && iso < selectedCheckOut);

  const isCheckoutTurnoverDay = (iso: string) =>
    unavailable.some((r) => r.endDate === iso) && getDayStatus(iso) === 'available';

  return (
    <div className={`w-full rounded-xl border border-[#DDE3DF] bg-white transition-colors dark:border-[#1E3A30] dark:bg-[#0E2019] ${compact ? 'p-3' : 'p-4'}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMonthOffset((v) => Math.max(0, v - 1))}
          disabled={monthOffset === 0}
          aria-label="Previous month"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DDE3DF] text-[#0F3D2E] transition-colors hover:bg-[#F4F7F5] disabled:opacity-35 dark:border-[#24463A] dark:text-[#E5C773] dark:hover:bg-[#163329]"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-sm font-semibold text-[#18241E] dark:text-[#E8F0EC]">{monthLabel}</div>
        <button
          type="button"
          onClick={() => setMonthOffset((v) => Math.min(11, v + 1))}
          disabled={monthOffset >= 11}
          aria-label="Next month"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DDE3DF] text-[#0F3D2E] transition-colors hover:bg-[#F4F7F5] disabled:opacity-35 dark:border-[#24463A] dark:text-[#E5C773] dark:hover:bg-[#163329]"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#52615A] dark:text-[#A7B8B0]">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-1">
            {w}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell, idx) => {
          if (!cell.iso || cell.day === null) {
            return <div key={`empty-${idx}`} className="h-10" />;
          }

          const iso = cell.iso;
          const status = getDayStatus(iso);
          const selected = isSelectedEdge(iso);
          const inRange = isInSelectedRange(iso);
          const turnover = isCheckoutTurnoverDay(iso);

          // Allow selecting a booked startDate ONLY as a check-out date if check-in is already chosen before it
          const canSelectAsCheckOut =
            Boolean(selectedCheckIn && !selectedCheckOut && iso > selectedCheckIn) &&
            !unavailable.some((r) => selectedCheckIn! < r.endDate && r.startDate < iso);

          const interactive =
            Boolean(onSelectDate) &&
            iso >= today &&
            (status === 'available' || canSelectAsCheckOut);

          let cellClasses =
            'relative flex h-10 w-full flex-col items-center justify-center rounded-lg text-xs font-medium tabular-nums transition-colors';

          if (selected) {
            cellClasses += ' bg-[#0F3D2E] text-white font-semibold dark:bg-[#C69C3A] dark:text-[#0A291F]';
          } else if (inRange) {
            cellClasses += ' bg-[#E8F0EC] text-[#0F3D2E] dark:bg-[#163B2E] dark:text-[#E5C773]';
          } else if (status === 'past') {
            cellClasses += ' text-[#B4BEB9] cursor-default dark:text-[#41584E]';
          } else if (status === 'booked') {
            cellClasses += ' bg-[#F3ECEC] text-[#9B6B6B] line-through dark:bg-[#2F1A1A] dark:text-[#D19A9A]';
          } else if (status === 'blocked') {
            cellClasses += ' bg-[#EFECE6] text-[#7D7465] line-through dark:bg-[#242621] dark:text-[#9E9584]';
          } else if (status === 'held') {
            cellClasses += ' bg-[#F9F2DF] text-[#8D6B1D] dark:bg-[#3A2E11] dark:text-[#F1D58A]';
          } else {
            cellClasses += ' text-[#18241E] hover:bg-[#E8F0EC] hover:text-[#0F3D2E] dark:text-[#E8F0EC] dark:hover:bg-[#163329] dark:hover:text-[#E5C773]';
          }

          return (
            <button
              key={iso}
              type="button"
              disabled={!interactive}
              onClick={() => onSelectDate?.(iso)}
              title={
                status === 'booked'
                  ? canSelectAsCheckOut
                    ? 'Available as check-out day'
                    : 'Booked'
                  : status === 'blocked'
                    ? 'Blocked / unavailable'
                    : status === 'held'
                      ? 'Pending payment'
                      : turnover
                        ? 'Available (previous guest checks out)'
                        : 'Available'
              }
              className={cellClasses}
            >
              <span>{cell.day}</span>
              {status === 'held' && !selected && (
                <span className="text-[9px] leading-none font-normal">Hold</span>
              )}
              {turnover && !selected && status === 'available' && (
                <span className="text-[9px] leading-none font-normal text-[#8D6B1D] dark:text-[#E5C773]">CO*</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#DDE3DF] pt-2.5 text-[11px] text-[#52615A] dark:border-[#1E3A30] dark:text-[#A7B8B0]">
        <span>Open = Available</span>
        <span aria-hidden="true">·</span>
        <span className="line-through text-[#9B6B6B] dark:text-[#D19A9A]">Booked</span>
        <span aria-hidden="true">·</span>
        <span className="text-[#8D6B1D] dark:text-[#E5C773]">Pending</span>
        <span aria-hidden="true">·</span>
        <span className="text-[#7D7465] dark:text-[#A7B8B0]">CO* Check-out day free for check-in</span>
      </div>
    </div>
  );
}
