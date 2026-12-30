import crypto from 'node:crypto';
import type { NightlyBreakdownItem } from '../types.ts';

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const BOOKING_HOLD_MS = 2 * 60 * 60 * 1000;

export function computeHoldExpiry(fromMs: number = Date.now()): Date {
  return new Date(fromMs + BOOKING_HOLD_MS);
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const dt = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === value;
}

export function addDaysIso(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffNights(checkIn: string, checkOut: string): number {
  const start = new Date(`${checkIn}T00:00:00.000Z`).getTime();
  const end = new Date(`${checkOut}T00:00:00.000Z`).getTime();
  return Math.round((end - start) / 86400000);
}

export function getNairobiTodayIso(): string {
  // Africa/Nairobi is UTC+3 year-round (no DST)
  const nowNairobi = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return nowNairobi.toISOString().slice(0, 10);
}

export function normalizeKenyanPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 10 && (digits[1] === '7' || digits[1] === '1')) {
    return `254${digits.slice(1)}`;
  }
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) {
    return `254${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return null;
}

export function formatPhoneDisplay(normalizedOrRaw: string): string {
  const digits = normalizedOrRaw.replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) {
    const local = `0${digits.slice(3)}`;
    return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
  }
  return normalizedOrRaw.trim();
}

export function generateBookingReference(): string {
  const year = getNairobiTodayIso().slice(0, 4);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 10; i++) {
    suffix += chars[crypto.randomInt(0, chars.length)];
  }
  return `SDB-${year}-${suffix}`;
}

export function calculateNightlyBreakdown(params: {
  unitId: number;
  baseRateKes: number;
  weekendRateKes: number;
  weekendDays: number[];
  checkIn: string;
  checkOut: string;
  seasonalRates: Array<{
    unitId: number | null;
    label: string;
    startDate: string;
    endDate: string;
    nightlyRateKes: number;
  }>;
}): { nights: number; totalAmountKes: number; nightlyBreakdown: NightlyBreakdownItem[] } {
  const nights = diffNights(params.checkIn, params.checkOut);
  if (nights <= 0 || nights > 180) {
    throw new Error('Stay must be between 1 and 180 nights.');
  }

  const breakdown: NightlyBreakdownItem[] = [];
  let total = 0;

  for (let i = 0; i < nights; i++) {
    const nightDate = addDaysIso(params.checkIn, i);
    const dayOfWeek = new Date(`${nightDate}T00:00:00.000Z`).getUTCDay();

    // Unit-specific seasonal rate overrides global seasonal rate
    const unitSeasonal = params.seasonalRates.find(
      (sr) => sr.unitId === params.unitId && nightDate >= sr.startDate && nightDate < sr.endDate,
    );
    const globalSeasonal = params.seasonalRates.find(
      (sr) => sr.unitId === null && nightDate >= sr.startDate && nightDate < sr.endDate,
    );
    const matchedSeasonal = unitSeasonal ?? globalSeasonal;

    if (matchedSeasonal) {
      breakdown.push({
        date: nightDate,
        rateKes: matchedSeasonal.nightlyRateKes,
        label: matchedSeasonal.label,
        isWeekend: params.weekendDays.includes(dayOfWeek),
        isHoliday: true,
      });
      total += matchedSeasonal.nightlyRateKes;
    } else if (params.weekendDays.includes(dayOfWeek) && params.weekendRateKes !== params.baseRateKes) {
      breakdown.push({
        date: nightDate,
        rateKes: params.weekendRateKes,
        label: 'Weekend rate',
        isWeekend: true,
        isHoliday: false,
      });
      total += params.weekendRateKes;
    } else {
      breakdown.push({
        date: nightDate,
        rateKes: params.baseRateKes,
        label: 'Standard rate',
        isWeekend: params.weekendDays.includes(dayOfWeek),
        isHoliday: false,
      });
      total += params.baseRateKes;
    }
  }

  return { nights, totalAmountKes: total, nightlyBreakdown: breakdown };
}

export function isFreeCancellationEligible(
  checkInDate: string,
  checkInTime: string,
  freeHours: number,
): boolean {
  const safeTime = TIME_RE.test(checkInTime) ? checkInTime : '14:00';
  // Check-in timestamp interpreted in East Africa Time (+03:00)
  const checkInMs = new Date(`${checkInDate}T${safeTime}:00+03:00`).getTime();
  const hoursUntil = (checkInMs - Date.now()) / 3600000;
  return hoursUntil >= freeHours;
}

export function formatTime12Hour(hhmm: string): string {
  if (!TIME_RE.test(hhmm)) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${period}`;
}

export function formatKes(amount: number): string {
  return `KSh ${Number(amount || 0).toLocaleString('en-KE')}`;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  // Guard against spreadsheet formula injection
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${guarded.replaceAll('"', '""')}"`;
}

export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  // Half-open [start, end) overlap: check-out day == next check-in day does NOT overlap
  return aStart < bEnd && bStart < aEnd;
}
