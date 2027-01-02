import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { and, asc, desc, eq, gt, gte, ilike, inArray, lt, or, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  blockedDates,
  bookings,
  guestReviews,
  payments,
  propertySettings,
  seasonalRates,
  staffAuditLogs,
  staffUsers,
  unitPhotos,
  units,
} from './src/db/schema.ts';
import {
  ACTIVE_BOOKING_STATUSES,
  acquireUnitBookingLock,
  checkRangeConflict,
  ensureSeedData,
  expireOverdueHolds,
  getAllSeasonalRatesForRange,
  getNotificationLogsWithRefs,
  getSettings,
  getUnavailableRanges,
  getUnitCountAndActiveOccupancy,
  getUnitsWithPhotos,
  isPgErrorCode,
  serializeBookingRow,
} from './src/db/queries.ts';
import {
  ISO_DATE_RE,
  TIME_RE,
  addDaysIso,
  calculateNightlyBreakdown,
  computeHoldExpiry,
  formatKes,
  generateBookingReference,
  getNairobiTodayIso,
  isFreeCancellationEligible,
  isValidIsoDate,
  normalizeKenyanPhone,
  sanitizeCsvCell,
  slugify,
} from './src/lib/pricing.ts';
import {
  dispatchBookingNotification,
  isEmailConfigured,
  isSmsConfigured,
} from './src/lib/notifications.ts';
import { requireAuth, requireOwner, requireStaff, type AuthRequest } from './src/middleware/auth.ts';
import { createRateLimiter } from './src/middleware/rateLimit.ts';
import {
  extendHoldForPaymentInProgress,
  getMpesaEnv,
  initiateStkPush,
  isMpesaConfigured,
  verifyCallbackSecret,
} from './src/lib/mpesa.ts';
import { processMpesaStkCallback } from './src/lib/mpesaCallback.ts';
import { recordStaffAuditLog } from './src/lib/audit.ts';
import type { AuditLogCategory, GuestSummary } from './src/types.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

class RangeConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RangeConflictError';
  }
}

// Periodic hold expiry sweep (non-blocking, no retry loop)
const holdSweepTimer = setInterval(() => {
  void expireOverdueHolds();
}, 60 * 1000);
holdSweepTimer.unref?.();

// Rate limiters for public write and lookup endpoints
const publicBookingLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  keyPrefix: 'pub-book',
  message: 'Too many booking attempts from this connection. Please wait 15 minutes or call us to reserve.',
});

const publicLookupLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyPrefix: 'pub-lookup',
  message: 'Too many booking lookups. Please wait a few minutes and try again.',
});

const publicCancelLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  keyPrefix: 'pub-cancel',
  message: 'Too many cancellation requests. Please wait a few minutes or call our host directly.',
});

const publicReviewLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyPrefix: 'pub-review',
  message: 'You have submitted several reviews recently. Please try again later.',
});

const publicMpesaLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyPrefix: 'pub-mpesa',
  message: 'Too many M-Pesa payment requests. Please wait a few minutes and try again.',
});

// Validation schemas
const quoteSchema = z.object({
  unitId: z.coerce.number().int().positive(),
  checkIn: z.string().regex(ISO_DATE_RE),
  checkOut: z.string().regex(ISO_DATE_RE),
  guestCount: z.coerce.number().int().min(1).max(20).optional(),
});

const publicBookingSchema = z.object({
  unitId: z.coerce.number().int().positive(),
  checkIn: z.string().regex(ISO_DATE_RE),
  checkOut: z.string().regex(ISO_DATE_RE),
  guestCount: z.coerce.number().int().min(1).max(20),
  guestName: z.string().trim().min(2).max(120),
  guestPhone: z.string().trim().min(9).max(24),
  guestEmail: z.string().trim().email().max(160).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional(),
});

const adminBookingCreateSchema = z.object({
  unitId: z.coerce.number().int().positive(),
  checkIn: z.string().regex(ISO_DATE_RE),
  checkOut: z.string().regex(ISO_DATE_RE),
  guestCount: z.coerce.number().int().min(1).max(20),
  guestName: z.string().trim().min(2).max(120),
  guestPhone: z.string().trim().min(9).max(24),
  guestEmail: z.string().trim().email().max(160).optional().or(z.literal('')),
  customCheckInTime: z.string().regex(TIME_RE).optional(),
  customCheckOutTime: z.string().regex(TIME_RE).optional(),
  paymentMethod: z.enum(['pay_on_arrival', 'cash', 'mpesa', 'bank']).default('pay_on_arrival'),
  markPaidNow: z.boolean().default(false),
  status: z.enum(['confirmed', 'checked_in', 'pending_payment']).default('confirmed'),
  notes: z.string().trim().max(500).optional(),
});

const adminBookingPatchSchema = z.object({
  unitId: z.coerce.number().int().positive().optional(),
  checkIn: z.string().regex(ISO_DATE_RE).optional(),
  checkOut: z.string().regex(ISO_DATE_RE).optional(),
  guestCount: z.coerce.number().int().min(1).max(20).optional(),
  guestName: z.string().trim().min(2).max(120).optional(),
  guestPhone: z.string().trim().min(9).max(24).optional(),
  guestEmail: z.string().trim().email().max(160).optional().or(z.literal('')),
  customCheckInTime: z.string().regex(TIME_RE).optional(),
  customCheckOutTime: z.string().regex(TIME_RE).optional(),
  status: z
    .enum(['pending_payment', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'expired'])
    .optional(),
  cancellationStatus: z.enum(['none', 'requested', 'approved', 'declined']).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

const recordPaymentSchema = z.object({
  amountKes: z.coerce.number().int().positive().max(10_000_000),
  method: z.enum(['cash', 'mpesa_paybill', 'bank']),
  mpesaReceiptNumber: z.string().trim().max(40).optional(),
  confirmBooking: z.boolean().default(true),
});

const unitCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  summary: z.string().trim().max(240).default(''),
  description: z.string().trim().max(1500).default(''),
  maxGuests: z.coerce.number().int().min(1).max(20).default(2),
  bedrooms: z.coerce.number().int().min(0).max(10).default(1),
  bathrooms: z.coerce.number().int().min(1).max(10).default(1),
  baseRateKes: z.coerce.number().int().min(500).max(1_000_000),
  weekendRateKes: z.coerce.number().int().min(500).max(1_000_000),
  amenities: z.array(z.string().trim().min(1).max(60)).max(24).default([]),
  isActive: z.boolean().default(true),
});

const seasonalRateSchema = z.object({
  unitId: z.coerce.number().int().positive().nullable().optional(),
  label: z.string().trim().min(2).max(80),
  startDate: z.string().regex(ISO_DATE_RE),
  endDate: z.string().regex(ISO_DATE_RE),
  nightlyRateKes: z.coerce.number().int().min(500).max(1_000_000),
});

const blockSchema = z.object({
  unitId: z.coerce.number().int().positive(),
  startDate: z.string().regex(ISO_DATE_RE),
  endDate: z.string().regex(ISO_DATE_RE),
  reason: z.string().trim().min(2).max(160).default('Maintenance'),
});

const staffSchema = z.object({
  email: z.string().trim().email().max(160),
  displayName: z.string().trim().min(2).max(80),
  role: z.enum(['owner', 'caretaker']),
});

const settingsPatchSchema = z.object({
  propertyName: z.string().trim().min(2).max(80).optional(),
  tagline: z.string().trim().min(2).max(180).optional(),
  locationLabel: z.string().trim().min(2).max(180).optional(),
  primaryPhone: z.string().trim().min(7).max(30).optional(),
  secondaryPhone: z.string().trim().min(7).max(30).optional(),
  defaultCheckInTime: z.string().regex(TIME_RE).optional(),
  defaultCheckOutTime: z.string().regex(TIME_RE).optional(),
  freeCancellationHours: z.coerce.number().int().min(0).max(336).optional(),
  weekendDays: z.array(z.coerce.number().int().min(0).max(6)).max(7).optional(),
  mapLat: z.coerce.number().min(-90).max(90).optional(),
  mapLng: z.coerce.number().min(-180).max(180).optional(),
  directionsNote: z.string().trim().max(500).optional(),
});

const publicReviewSchema = z.object({
  guestName: z.string().trim().min(2).max(80),
  unitName: z.string().trim().min(2).max(80).default('Bedsitter'),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(10).max(600),
  stayLabel: z.string().trim().max(40).optional(),
});

// ---------------------------------------------------------------------------
// Public endpoints (no login required)
// ---------------------------------------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/media/:photoId', async (req: Request, res: Response) => {
  const photoId = Number(req.params['photoId']);
  if (!Number.isInteger(photoId) || photoId <= 0) {
    res.status(400).end();
    return;
  }
  try {
    const [photo] = await db
      .select({ imageData: unitPhotos.imageData, mimeType: unitPhotos.mimeType })
      .from(unitPhotos)
      .where(eq(unitPhotos.id, photoId))
      .limit(1);

    if (!photo || !photo.imageData) {
      res.status(404).end();
      return;
    }

    const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    const mime = photo.mimeType && allowedMimes.has(photo.mimeType) ? photo.mimeType : 'image/jpeg';
    const buf = Buffer.from(photo.imageData, 'base64');
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch (error) {
    console.error('Media serve error:', error);
    res.status(500).end();
  }
});

app.get('/api/public/property', async (_req: Request, res: Response) => {
  try {
    await ensureSeedData();
    const [settings, unitList] = await Promise.all([
      getSettings(),
      getUnitsWithPhotos(true),
    ]);
    const today = getNairobiTodayIso();
    const upcomingRates = await db
      .select()
      .from(seasonalRates)
      .where(gte(seasonalRates.endDate, today))
      .orderBy(asc(seasonalRates.startDate))
      .limit(12);

    res.json({
      settings,
      units: unitList,
      seasonalRates: upcomingRates,
      mpesaConfigured: isMpesaConfigured(),
      mpesaEnv: getMpesaEnv(),
    });
  } catch (error) {
    console.error('Failed to load property data:', error);
    res.status(500).json({ error: 'Unable to load property details right now.' });
  }
});

app.get('/api/public/availability', async (req: Request, res: Response) => {
  try {
    const unitId = Number(req.query['unitId']);
    const today = getNairobiTodayIso();
    const from = typeof req.query['from'] === 'string' && isValidIsoDate(req.query['from'])
      ? req.query['from']
      : today;
    const to = typeof req.query['to'] === 'string' && isValidIsoDate(req.query['to'])
      ? req.query['to']
      : addDaysIso(from, 120);

    if (!Number.isInteger(unitId) || unitId <= 0) {
      res.status(400).json({ error: 'Valid unitId is required.' });
      return;
    }

    const ranges = await getUnavailableRanges(unitId, from, to);
    res.json({ unitId, from, to, unavailable: ranges });
  } catch (error) {
    console.error('Availability lookup failed:', error);
    res.status(500).json({ error: 'Could not load availability.' });
  }
});

app.post('/api/public/quote', async (req: Request, res: Response) => {
  const parsed = quoteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please select valid unit and dates.' });
    return;
  }

  const { unitId, checkIn, checkOut } = parsed.data;
  if (!isValidIsoDate(checkIn) || !isValidIsoDate(checkOut) || checkOut <= checkIn) {
    res.status(400).json({ error: 'Check-out date must be after check-in date.' });
    return;
  }

  try {
    const settings = await getSettings();
    const [unitRow] = await db
      .select()
      .from(units)
      .where(and(eq(units.id, unitId), eq(units.isActive, true)))
      .limit(1);

    if (!unitRow) {
      res.status(404).json({ error: 'Unit not found.' });
      return;
    }

    if (parsed.data.guestCount && parsed.data.guestCount > unitRow.maxGuests) {
      res.status(400).json({
        error: `${unitRow.name} accommodates up to ${unitRow.maxGuests} guests.`,
      });
      return;
    }

    const rateRows = await getAllSeasonalRatesForRange(checkIn, checkOut);
    const calc = calculateNightlyBreakdown({
      unitId,
      baseRateKes: unitRow.baseRateKes,
      weekendRateKes: unitRow.weekendRateKes,
      weekendDays: settings.weekendDays,
      checkIn,
      checkOut,
      seasonalRates: rateRows,
    });

    const conflict = await checkRangeConflict(unitId, checkIn, checkOut);

    res.json({
      unitId,
      unitName: unitRow.name,
      checkIn,
      checkOut,
      nights: calc.nights,
      nightlyBreakdown: calc.nightlyBreakdown,
      totalAmountKes: calc.totalAmountKes,
      defaultCheckInTime: settings.defaultCheckInTime,
      defaultCheckOutTime: settings.defaultCheckOutTime,
      freeCancellationHours: settings.freeCancellationHours,
      available: conflict === null,
      conflictReason: conflict ?? undefined,
    });
  } catch (error) {
    console.error('Quote calculation error:', error);
    const message = error instanceof Error ? error.message : 'Unable to calculate price.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/public/bookings', publicBookingLimiter, async (req: Request, res: Response) => {
  const parsed = publicBookingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required booking details accurately.' });
    return;
  }

  const input = parsed.data;
  const today = getNairobiTodayIso();
  if (!isValidIsoDate(input.checkIn) || !isValidIsoDate(input.checkOut) || input.checkOut <= input.checkIn) {
    res.status(400).json({ error: 'Check-out date must be after check-in date.' });
    return;
  }
  if (input.checkIn < today) {
    res.status(400).json({ error: 'Check-in date cannot be in the past.' });
    return;
  }

  const normalizedPhone = normalizeKenyanPhone(input.guestPhone);
  if (!normalizedPhone) {
    res.status(400).json({ error: 'Please enter a valid Kenyan phone number (e.g. 0727 774 419).' });
    return;
  }

  try {
    await expireOverdueHolds();
    const settings = await getSettings();
    const [unitRow] = await db
      .select()
      .from(units)
      .where(and(eq(units.id, input.unitId), eq(units.isActive, true)))
      .limit(1);

    if (!unitRow) {
      res.status(404).json({ error: 'Selected unit is no longer available.' });
      return;
    }

    if (input.guestCount > unitRow.maxGuests) {
      res.status(400).json({
        error: `${unitRow.name} accommodates up to ${unitRow.maxGuests} guests.`,
      });
      return;
    }

    // Recompute all prices strictly on the server
    const rateRows = await getAllSeasonalRatesForRange(input.checkIn, input.checkOut);
    const calc = calculateNightlyBreakdown({
      unitId: input.unitId,
      baseRateKes: unitRow.baseRateKes,
      weekendRateKes: unitRow.weekendRateKes,
      weekendDays: settings.weekendDays,
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      seasonalRates: rateRows,
    });

    const reference = generateBookingReference();
    const holdExpiresAt = computeHoldExpiry();
    const freeCancel = isFreeCancellationEligible(
      input.checkIn,
      settings.defaultCheckInTime,
      settings.freeCancellationHours,
    );

    const created = await db.transaction(async (tx) => {
      await acquireUnitBookingLock(tx, unitRow.id);
      const conflict = await checkRangeConflict(
        unitRow.id,
        input.checkIn,
        input.checkOut,
        undefined,
        tx,
      );
      if (conflict) {
        throw new RangeConflictError(conflict);
      }

      const [row] = await tx
        .insert(bookings)
        .values({
          reference,
          unitId: unitRow.id,
          guestName: input.guestName,
          guestPhone: normalizedPhone,
          guestEmail: input.guestEmail || null,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          nights: calc.nights,
          customCheckInTime: settings.defaultCheckInTime,
          customCheckOutTime: settings.defaultCheckOutTime,
          guestCount: input.guestCount,
          status: 'pending_payment',
          paymentStatus: 'unpaid',
          paymentMethod: 'pay_on_arrival',
          nightlyBreakdown: calc.nightlyBreakdown,
          totalAmountKes: calc.totalAmountKes,
          holdExpiresAt,
          cancellationFreeEligible: freeCancel,
          source: 'online',
          notes: input.notes || null,
        })
        .returning();
      return row;
    });

    void dispatchBookingNotification({
      bookingId: created.id,
      reference: created.reference,
      eventType: 'booking_held',
      guestName: created.guestName,
      guestPhone: created.guestPhone,
      guestEmail: created.guestEmail,
      unitName: unitRow.name,
      checkIn: created.checkIn,
      checkOut: created.checkOut,
      checkInTime: created.customCheckInTime,
      checkOutTime: created.customCheckOutTime,
      totalAmountKes: created.totalAmountKes,
      paymentLabel: 'Awaiting staff approval or payment (2-hour hold)',
      primaryPhone: settings.primaryPhone,
      secondaryPhone: settings.secondaryPhone,
      holdExpiresAt: created.holdExpiresAt ? created.holdExpiresAt.toISOString() : null,
    });

    res.status(201).json({
      booking: serializeBookingRow(created, unitRow.name, settings.freeCancellationHours),
    });
  } catch (error) {
    if (error instanceof RangeConflictError) {
      res.status(409).json({ error: error.message });
      return;
    }
    if (isPgErrorCode(error, '23P01')) {
      res.status(409).json({
        error: 'Those dates were just reserved by another guest. Please select different dates.',
      });
      return;
    }
    console.error('Create booking error:', error);
    res.status(500).json({ error: 'Could not complete booking. Please try again.' });
  }
});

app.get('/api/public/bookings/lookup', publicLookupLimiter, async (req: Request, res: Response) => {
  const reference = String(req.query['reference'] ?? '').trim().toUpperCase();
  const phoneRaw = String(req.query['phone'] ?? '').trim();
  const normalizedPhone = normalizeKenyanPhone(phoneRaw);

  if (!reference || !normalizedPhone) {
    res.status(400).json({ error: 'Enter both your booking reference and phone number.' });
    return;
  }

  try {
    await expireOverdueHolds();
    const settings = await getSettings();
    const [row] = await db
      .select({ booking: bookings, unitName: units.name })
      .from(bookings)
      .innerJoin(units, eq(bookings.unitId, units.id))
      .where(and(eq(bookings.reference, reference), eq(bookings.guestPhone, normalizedPhone)))
      .limit(1);

    if (!row) {
      res.status(404).json({
        error: 'We could not find a booking matching that reference and phone number.',
      });
      return;
    }

    const paymentRows = await db
      .select()
      .from(payments)
      .where(eq(payments.bookingId, row.booking.id))
      .orderBy(desc(payments.createdAt));

    res.json({
      booking: serializeBookingRow(
        row.booking,
        row.unitName,
        settings.freeCancellationHours,
        paymentRows,
      ),
      freeCancellationHours: settings.freeCancellationHours,
    });
  } catch (error) {
    console.error('Guest lookup error:', error);
    res.status(500).json({ error: 'Unable to look up booking right now.' });
  }
});

app.post('/api/public/bookings/cancel-request', publicCancelLimiter, async (req: Request, res: Response) => {
  const reference = String(req.body?.reference ?? '').trim().toUpperCase();
  const phoneRaw = String(req.body?.phone ?? '').trim();
  const reason = String(req.body?.reason ?? '').trim().slice(0, 400);
  const normalizedPhone = normalizeKenyanPhone(phoneRaw);

  if (!reference || !normalizedPhone) {
    res.status(400).json({ error: 'Booking reference and phone number are required.' });
    return;
  }

  try {
    const settings = await getSettings();
    const [row] = await db
      .select({ booking: bookings, unitName: units.name })
      .from(bookings)
      .innerJoin(units, eq(bookings.unitId, units.id))
      .where(and(eq(bookings.reference, reference), eq(bookings.guestPhone, normalizedPhone)))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Booking not found for that reference and phone number.' });
      return;
    }

    if (row.booking.status === 'cancelled' || row.booking.status === 'expired') {
      res.status(400).json({ error: 'This booking is already cancelled or expired.' });
      return;
    }
    if (row.booking.status === 'checked_in' || row.booking.status === 'checked_out') {
      res.status(400).json({ error: 'Cannot cancel a stay that has already started or ended.' });
      return;
    }

    const eligibleFree = isFreeCancellationEligible(
      row.booking.checkIn,
      row.booking.customCheckInTime,
      settings.freeCancellationHours,
    );

    // Free cancellations >=24h cancel automatically and free the dates immediately.
    // Inside 24h, log a review request for the host/admin.
    const nextStatus = eligibleFree ? 'cancelled' : row.booking.cancellationStatus === 'approved' ? 'cancelled' : row.booking.status;
    const nextCancelStatus = eligibleFree ? 'approved' : 'requested';

    const [updated] = await db
      .update(bookings)
      .set({
        status: nextStatus,
        cancellationRequestedAt: new Date(),
        cancellationReason: reason || 'Guest requested cancellation online',
        cancellationStatus: nextCancelStatus,
        cancellationFreeEligible: eligibleFree,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, row.booking.id))
      .returning();

    void dispatchBookingNotification({
      bookingId: updated.id,
      reference: updated.reference,
      eventType: eligibleFree ? 'booking_cancelled' : 'cancellation_requested',
      guestName: updated.guestName,
      guestPhone: updated.guestPhone,
      guestEmail: updated.guestEmail,
      unitName: row.unitName,
      checkIn: updated.checkIn,
      checkOut: updated.checkOut,
      checkInTime: updated.customCheckInTime,
      checkOutTime: updated.customCheckOutTime,
      totalAmountKes: updated.totalAmountKes,
      paymentLabel: eligibleFree
        ? `Free cancellation (${settings.freeCancellationHours}h+ notice)`
        : 'Pending host review',
      primaryPhone: settings.primaryPhone,
      secondaryPhone: settings.secondaryPhone,
    });

    res.json({
      booking: serializeBookingRow(updated, row.unitName, settings.freeCancellationHours),
      autoCancelled: eligibleFree,
      message: eligibleFree
        ? 'Your booking has been cancelled free of charge and the dates are released.'
        : `Your stay is less than ${settings.freeCancellationHours} hours away. We logged your cancellation request for immediate host review — please also call or WhatsApp us if urgent.`,
    });
  } catch (error) {
    console.error('Cancel request error:', error);
    res.status(500).json({ error: 'Unable to submit cancellation request.' });
  }
});

// M-Pesa Daraja STK Push initiation (sandbox-first)
app.post('/api/public/bookings/:reference/mpesa/stk-push', publicMpesaLimiter, async (req: Request, res: Response) => {
  if (!isMpesaConfigured()) {
    res.status(503).json({
      error: 'M-Pesa STK Push is not configured yet. Please contact the host to confirm payment.',
    });
    return;
  }

  const reference = String(req.params['reference'] ?? '').trim().toUpperCase();
  const bookingPhone = normalizeKenyanPhone(String(req.body?.bookingPhone ?? req.body?.phone ?? ''));
  const mpesaPhone = normalizeKenyanPhone(String(req.body?.phone ?? req.body?.bookingPhone ?? ''));

  if (!reference || !bookingPhone || !mpesaPhone) {
    res.status(400).json({ error: 'Provide your booking reference and a valid Kenyan M-Pesa phone number.' });
    return;
  }
  if (!mpesaPhone.startsWith('254') || mpesaPhone.length !== 12) {
    res.status(400).json({ error: 'Enter a valid Safaricom M-Pesa number (e.g. 0712 345 678).' });
    return;
  }

  try {
    await expireOverdueHolds();
    const [row] = await db
      .select({ booking: bookings, unitName: units.name })
      .from(bookings)
      .innerJoin(units, eq(bookings.unitId, units.id))
      .where(and(eq(bookings.reference, reference), eq(bookings.guestPhone, bookingPhone)))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Booking not found for that reference and phone number.' });
      return;
    }
    if (row.booking.status === 'cancelled' || row.booking.status === 'expired') {
      res.status(400).json({ error: 'This booking is expired or cancelled and cannot be paid.' });
      return;
    }
    if (row.booking.paymentStatus === 'paid') {
      res.status(400).json({ error: 'This booking is already fully paid.' });
      return;
    }

    const paidSumRows = await db
      .select({ total: sql<number>`COALESCE(SUM(${payments.amountKes}), 0)::int` })
      .from(payments)
      .where(and(eq(payments.bookingId, row.booking.id), eq(payments.status, 'verified_paid')));
    const alreadyPaid = Number(paidSumRows[0]?.total ?? 0);
    const amountDueKes = Math.max(0, row.booking.totalAmountKes - alreadyPaid);
    if (amountDueKes <= 0) {
      res.status(400).json({ error: 'No remaining balance is due for this booking.' });
      return;
    }

    const pushResult = await initiateStkPush({
      phone254: mpesaPhone,
      amountKes: amountDueKes,
      accountReference: row.booking.reference,
      transactionDesc: 'Sondip Stay',
    });

    const extendedHold = extendHoldForPaymentInProgress(row.booking.holdExpiresAt);
    await db.transaction(async (tx) => {
      await tx.insert(payments).values({
        bookingId: row.booking.id,
        amountKes: amountDueKes,
        method: 'mpesa_stk',
        status: 'initiated',
        phoneNumber: mpesaPhone,
        merchantRequestId: pushResult.merchantRequestId || null,
        checkoutRequestId: pushResult.checkoutRequestId,
        resultDesc: 'STK Push sent — awaiting guest PIN & verification',
      });

      await tx
        .update(bookings)
        .set({
          paymentStatus: row.booking.paymentStatus === 'paid' ? 'paid' : 'pending',
          holdExpiresAt:
            row.booking.status === 'pending_payment' ? extendedHold : row.booking.holdExpiresAt,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, row.booking.id));
    });

    res.status(201).json({
      merchantRequestId: pushResult.merchantRequestId,
      checkoutRequestId: pushResult.checkoutRequestId,
      amountKes: amountDueKes,
      holdExpiresAt:
        row.booking.status === 'pending_payment' ? extendedHold.toISOString() : null,
      env: getMpesaEnv(),
      message: pushResult.customerMessage,
    });
  } catch (error) {
    console.error('M-Pesa STK Push error:', error);
    const message = error instanceof Error ? error.message : 'Unable to send M-Pesa prompt right now.';
    res.status(502).json({ error: message });
  }
});

// Guest payment status polling endpoint
app.get('/api/public/bookings/:reference/payment-status', publicLookupLimiter, async (req: Request, res: Response) => {
  const reference = String(req.params['reference'] ?? '').trim().toUpperCase();
  const normalizedPhone = normalizeKenyanPhone(String(req.query['phone'] ?? ''));

  if (!reference || !normalizedPhone) {
    res.status(400).json({ error: 'Booking reference and phone number are required.' });
    return;
  }

  try {
    await expireOverdueHolds();
    const settings = await getSettings();
    const [row] = await db
      .select({ booking: bookings, unitName: units.name })
      .from(bookings)
      .innerJoin(units, eq(bookings.unitId, units.id))
      .where(and(eq(bookings.reference, reference), eq(bookings.guestPhone, normalizedPhone)))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const paymentRows = await db
      .select()
      .from(payments)
      .where(eq(payments.bookingId, row.booking.id))
      .orderBy(desc(payments.createdAt))
      .limit(5);

    const latestPayment = paymentRows[0] ?? null;

    res.json({
      booking: serializeBookingRow(row.booking, row.unitName, settings.freeCancellationHours, paymentRows),
      latestPayment: latestPayment
        ? {
            id: latestPayment.id,
            status: latestPayment.status,
            amountKes: latestPayment.amountKes,
            mpesaReceiptNumber: latestPayment.mpesaReceiptNumber,
            resultDesc: latestPayment.resultDesc,
            checkoutRequestId: latestPayment.checkoutRequestId,
          }
        : null,
    });
  } catch (error) {
    console.error('Payment status poll error:', error);
    res.status(500).json({ error: 'Unable to check payment status.' });
  }
});

// Safaricom Daraja STK Push callback (verified + idempotent)
app.post('/api/mpesa/callback', async (req: Request, res: Response) => {
  const token = typeof req.query['token'] === 'string' ? req.query['token'] : undefined;
  if (!verifyCallbackSecret(token)) {
    res.status(401).json({ ResultCode: 1, ResultDesc: 'Unauthorized callback' });
    return;
  }

  try {
    const outcome = await processMpesaStkCallback(req.body);
    if (outcome.kind === 'invalid_payload') {
      res.status(400).json({ ResultCode: 1, ResultDesc: outcome.reason });
      return;
    }

    if (outcome.kind === 'verified_paid') {
      const settings = await getSettings();
      const [row] = await db
        .select({ booking: bookings, unitName: units.name })
        .from(bookings)
        .innerJoin(units, eq(bookings.unitId, units.id))
        .where(eq(bookings.id, outcome.bookingId))
        .limit(1);

      if (row) {
        void dispatchBookingNotification({
          bookingId: row.booking.id,
          reference: row.booking.reference,
          eventType: 'payment_received',
          guestName: row.booking.guestName,
          guestPhone: row.booking.guestPhone,
          guestEmail: row.booking.guestEmail,
          unitName: row.unitName,
          checkIn: row.booking.checkIn,
          checkOut: row.booking.checkOut,
          checkInTime: row.booking.customCheckInTime,
          checkOutTime: row.booking.customCheckOutTime,
          totalAmountKes: row.booking.totalAmountKes,
          paymentLabel: `Paid via M-Pesa (${outcome.receiptNumber})`,
          primaryPhone: settings.primaryPhone,
          secondaryPhone: settings.secondaryPhone,
        });
      }
    }

    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  } catch (error) {
    console.error('M-Pesa callback processing error:', error);
    res.status(500).json({ ResultCode: 1, ResultDesc: 'Internal callback error' });
  }
});

app.get('/api/public/reviews', async (_req: Request, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(guestReviews)
      .where(eq(guestReviews.isApproved, true))
      .orderBy(desc(guestReviews.createdAt))
      .limit(50);

    const [stats] = await db
      .select({
        count: sql<number>`COUNT(*)::int`,
        avg: sql<number>`COALESCE(AVG(${guestReviews.rating}), 0)::float`,
      })
      .from(guestReviews)
      .where(eq(guestReviews.isApproved, true));

    const totalCount = Number(stats?.count ?? 0);
    const averageRating = totalCount > 0 ? Math.round(Number(stats?.avg ?? 0) * 10) / 10 : 0;

    res.json({
      reviews: rows.map((r) => ({
        id: r.id,
        guestName: r.guestName,
        unitName: r.unitName,
        rating: r.rating,
        comment: r.comment,
        stayLabel: r.stayLabel,
        createdAt: r.createdAt.toISOString(),
      })),
      averageRating,
      totalCount,
    });
  } catch (error) {
    console.error('Failed to load guest reviews:', error);
    res.status(500).json({ error: 'Unable to load guest reviews right now.' });
  }
});

app.post('/api/public/reviews', publicReviewLimiter, async (req: Request, res: Response) => {
  const parsed = publicReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Please enter your name, a 1–5 star rating, and a brief review (at least 10 characters).',
    });
    return;
  }

  const defaultStayLabel = new Intl.DateTimeFormat('en-KE', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Nairobi',
  }).format(new Date());

  try {
    const [created] = await db
      .insert(guestReviews)
      .values({
        guestName: parsed.data.guestName,
        unitName: parsed.data.unitName,
        rating: parsed.data.rating,
        comment: parsed.data.comment,
        stayLabel: parsed.data.stayLabel?.trim() || defaultStayLabel,
        isApproved: false,
      })
      .returning();

    res.status(201).json({
      message: 'Thank you! Your review has been submitted and will appear once approved by our team.',
      review: {
        id: created.id,
        guestName: created.guestName,
        unitName: created.unitName,
        rating: created.rating,
        comment: created.comment,
        stayLabel: created.stayLabel,
        isApproved: false,
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Failed to save guest review:', error);
    res.status(500).json({ error: 'Unable to submit your review right now. Please try again.' });
  }
});

// ---------------------------------------------------------------------------
// Admin API routes (Firebase Auth + Owner/Caretaker RBAC)
// ---------------------------------------------------------------------------

app.get('/api/admin/me', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  res.json({ staff: req.staff });
});

app.get('/api/admin/dashboard', requireAuth, requireStaff, async (_req: AuthRequest, res: Response) => {
  try {
    await expireOverdueHolds();
    const today = getNairobiTodayIso();
    const monthStart = `${today.slice(0, 7)}-01`;
    const settings = await getSettings();

    const [{ totalUnitsCount, activeStaysCount, occupancyRatePct }, bookingRows, paymentRows] =
      await Promise.all([
        getUnitCountAndActiveOccupancy(today),
        db
          .select({ booking: bookings, unitName: units.name })
          .from(bookings)
          .innerJoin(units, eq(bookings.unitId, units.id))
          .orderBy(desc(bookings.createdAt))
          .limit(300),
        db
          .select({
            payment: payments,
            reference: bookings.reference,
            guestName: bookings.guestName,
            unitName: units.name,
          })
          .from(payments)
          .innerJoin(bookings, eq(payments.bookingId, bookings.id))
          .innerJoin(units, eq(bookings.unitId, units.id))
          .orderBy(desc(payments.createdAt))
          .limit(50),
      ]);

    const checkInsToday = bookingRows
      .filter(
        (r) =>
          r.booking.checkIn === today &&
          (r.booking.status === 'confirmed' || r.booking.status === 'checked_in'),
      )
      .map((r) => serializeBookingRow(r.booking, r.unitName, settings.freeCancellationHours));

    const checkOutsToday = bookingRows
      .filter(
        (r) =>
          r.booking.checkOut === today &&
          (r.booking.status === 'confirmed' ||
            r.booking.status === 'checked_in' ||
            r.booking.status === 'checked_out'),
      )
      .map((r) => serializeBookingRow(r.booking, r.unitName, settings.freeCancellationHours));

    const monthlyPaidRows = await db
      .select({ total: sql<number>`COALESCE(SUM(${payments.amountKes}), 0)::int` })
      .from(payments)
      .where(
        and(
          eq(payments.status, 'verified_paid'),
          gte(payments.paidAt, new Date(`${monthStart}T00:00:00+03:00`)),
        ),
      );

    const pendingBalanceKes = bookingRows
      .filter(
        (r) =>
          r.booking.paymentStatus !== 'paid' &&
          (r.booking.status === 'confirmed' || r.booking.status === 'checked_in'),
      )
      .reduce((acc, r) => acc + r.booking.totalAmountKes, 0);

    const pendingCancellationsCount = bookingRows.filter(
      (r) => r.booking.cancellationStatus === 'requested',
    ).length;

    res.json({
      todayDate: today,
      checkInsToday,
      checkOutsToday,
      activeStaysCount,
      totalUnitsCount,
      occupancyRatePct,
      monthlyIncomeKes: Number(monthlyPaidRows[0]?.total ?? 0),
      pendingBalanceKes,
      pendingCancellationsCount,
      recentPayments: paymentRows.slice(0, 8).map((r) => ({
        id: r.payment.id,
        bookingId: r.payment.bookingId,
        bookingReference: r.reference,
        guestName: r.guestName,
        unitName: r.unitName,
        amountKes: r.payment.amountKes,
        method: r.payment.method,
        status: r.payment.status,
        phoneNumber: r.payment.phoneNumber,
        merchantRequestId: r.payment.merchantRequestId,
        checkoutRequestId: r.payment.checkoutRequestId,
        mpesaReceiptNumber: r.payment.mpesaReceiptNumber,
        resultDesc: r.payment.resultDesc,
        recordedBy: r.payment.recordedBy,
        paidAt: r.payment.paidAt ? r.payment.paidAt.toISOString() : null,
        createdAt: r.payment.createdAt.toISOString(),
      })),
      smsConfigured: isSmsConfigured(),
      emailConfigured: isEmailConfigured(),
      mpesaConfigured: isMpesaConfigured(),
      mpesaEnv: getMpesaEnv(),
    });
  } catch (error) {
    console.error('Admin dashboard error:', error);
    res.status(500).json({ error: 'Unable to load dashboard summary.' });
  }
});

app.get('/api/admin/bookings', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  try {
    await expireOverdueHolds();
    const settings = await getSettings();
    const statusFilter = typeof req.query['status'] === 'string' ? req.query['status'] : '';
    const unitFilter = Number(req.query['unitId']);
    const search = typeof req.query['q'] === 'string' ? req.query['q'].trim().toLowerCase() : '';

    const rows = await db
      .select({ booking: bookings, unitName: units.name })
      .from(bookings)
      .innerJoin(units, eq(bookings.unitId, units.id))
      .orderBy(desc(bookings.createdAt))
      .limit(500);

    const allPayments = await db.select().from(payments).orderBy(desc(payments.createdAt));
    const paymentsByBooking: Record<number, Array<typeof payments.$inferSelect>> = {};
    for (const p of allPayments) {
      if (!paymentsByBooking[p.bookingId]) paymentsByBooking[p.bookingId] = [];
      paymentsByBooking[p.bookingId].push(p);
    }

    const filtered = rows
      .filter((r) => {
        if (statusFilter && statusFilter !== 'all') {
          if (statusFilter === 'cancellation_requested') {
            if (r.booking.cancellationStatus !== 'requested') return false;
          } else if (r.booking.status !== statusFilter) {
            return false;
          }
        }
        if (Number.isInteger(unitFilter) && unitFilter > 0 && r.booking.unitId !== unitFilter) {
          return false;
        }
        if (search) {
          const hay = `${r.booking.reference} ${r.booking.guestName} ${r.booking.guestPhone} ${r.booking.guestEmail ?? ''} ${r.unitName}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .map((r) =>
        serializeBookingRow(
          r.booking,
          r.unitName,
          settings.freeCancellationHours,
          paymentsByBooking[r.booking.id] ?? [],
        ),
      );

    res.json({ bookings: filtered });
  } catch (error) {
    console.error('Admin bookings fetch error:', error);
    res.status(500).json({ error: 'Unable to load bookings.' });
  }
});

app.post('/api/admin/bookings', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  const parsed = adminBookingCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please check the booking details and try again.' });
    return;
  }

  const input = parsed.data;
  if (!isValidIsoDate(input.checkIn) || !isValidIsoDate(input.checkOut) || input.checkOut <= input.checkIn) {
    res.status(400).json({ error: 'Check-out date must be after check-in date.' });
    return;
  }

  const normalizedPhone = normalizeKenyanPhone(input.guestPhone);
  if (!normalizedPhone) {
    res.status(400).json({ error: 'Enter a valid guest phone number.' });
    return;
  }

  try {
    await expireOverdueHolds();
    const settings = await getSettings();
    const [unitRow] = await db.select().from(units).where(eq(units.id, input.unitId)).limit(1);
    if (!unitRow) {
      res.status(404).json({ error: 'Unit not found.' });
      return;
    }

    const rateRows = await getAllSeasonalRatesForRange(input.checkIn, input.checkOut);
    const calc = calculateNightlyBreakdown({
      unitId: unitRow.id,
      baseRateKes: unitRow.baseRateKes,
      weekendRateKes: unitRow.weekendRateKes,
      weekendDays: settings.weekendDays,
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      seasonalRates: rateRows,
    });

    const checkInTime = input.customCheckInTime || settings.defaultCheckInTime;
    const checkOutTime = input.customCheckOutTime || settings.defaultCheckOutTime;
    const reference = generateBookingReference();

    const created = await db.transaction(async (tx) => {
      await acquireUnitBookingLock(tx, unitRow.id);
      const conflict = await checkRangeConflict(
        unitRow.id,
        input.checkIn,
        input.checkOut,
        undefined,
        tx,
      );
      if (conflict) {
        throw new RangeConflictError(conflict);
      }

      const [row] = await tx
        .insert(bookings)
        .values({
          reference,
          unitId: unitRow.id,
          guestName: input.guestName,
          guestPhone: normalizedPhone,
          guestEmail: input.guestEmail || null,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          nights: calc.nights,
          customCheckInTime: checkInTime,
          customCheckOutTime: checkOutTime,
          guestCount: input.guestCount,
          status: input.status,
          paymentStatus: input.markPaidNow ? 'paid' : 'unpaid',
          paymentMethod: input.paymentMethod,
          nightlyBreakdown: calc.nightlyBreakdown,
          totalAmountKes: calc.totalAmountKes,
          holdExpiresAt: input.status === 'pending_payment' ? computeHoldExpiry() : null,
          cancellationFreeEligible: isFreeCancellationEligible(
            input.checkIn,
            checkInTime,
            settings.freeCancellationHours,
          ),
          source: 'walk_in',
          notes: input.notes || null,
        })
        .returning();

      if (input.markPaidNow) {
        await tx.insert(payments).values({
          bookingId: row.id,
          amountKes: calc.totalAmountKes,
          method: input.paymentMethod === 'mpesa' ? 'mpesa_paybill' : input.paymentMethod === 'bank' ? 'bank' : 'cash',
          status: 'verified_paid',
          phoneNumber: normalizedPhone,
          resultDesc: 'Recorded on walk-in creation',
          recordedBy: req.staff!.email,
          paidAt: new Date(),
        });
      }

      return row;
    });

    void recordStaffAuditLog({
      actor: req.staff!,
      action: 'booking_created',
      category: 'booking',
      targetType: 'booking',
      targetId: created.reference,
      summary: `Created walk-in booking ${created.reference} for ${created.guestName} (${unitRow.name})`,
      details: {
        unit: unitRow.name,
        checkIn: created.checkIn,
        checkOut: created.checkOut,
        status: created.status,
        totalAmountKes: created.totalAmountKes,
        markedPaidNow: input.markPaidNow,
      },
    });

    res.status(201).json({
      booking: serializeBookingRow(created, unitRow.name, settings.freeCancellationHours),
    });
  } catch (error) {
    if (error instanceof RangeConflictError) {
      res.status(409).json({ error: error.message });
      return;
    }
    if (isPgErrorCode(error, '23P01')) {
      res.status(409).json({ error: 'Selected dates conflict with an existing booking.' });
      return;
    }
    console.error('Admin walk-in create error:', error);
    res.status(500).json({ error: 'Unable to create booking.' });
  }
});

app.patch('/api/admin/bookings/:id', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid booking ID.' });
    return;
  }

  const parsed = adminBookingPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid booking update values.' });
    return;
  }

  try {
    const settings = await getSettings();
    const [existing] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const nextUnitId = parsed.data.unitId ?? existing.unitId;
    const nextCheckIn = parsed.data.checkIn ?? existing.checkIn;
    const nextCheckOut = parsed.data.checkOut ?? existing.checkOut;
    const nextStatus = parsed.data.status ?? existing.status;

    if (nextCheckOut <= nextCheckIn) {
      res.status(400).json({ error: 'Check-out date must be after check-in date.' });
      return;
    }

    const [unitRow] = await db.select().from(units).where(eq(units.id, nextUnitId)).limit(1);
    if (!unitRow) {
      res.status(404).json({ error: 'Target unit not found.' });
      return;
    }

    const datesChanged =
      nextUnitId !== existing.unitId ||
      nextCheckIn !== existing.checkIn ||
      nextCheckOut !== existing.checkOut;

    let nextNights = existing.nights;
    let nextTotal = existing.totalAmountKes;
    let nextBreakdown = existing.nightlyBreakdown;

    if (datesChanged) {
      const rateRows = await getAllSeasonalRatesForRange(nextCheckIn, nextCheckOut);
      const calc = calculateNightlyBreakdown({
        unitId: nextUnitId,
        baseRateKes: unitRow.baseRateKes,
        weekendRateKes: unitRow.weekendRateKes,
        weekendDays: settings.weekendDays,
        checkIn: nextCheckIn,
        checkOut: nextCheckOut,
        seasonalRates: rateRows,
      });
      nextNights = calc.nights;
      nextTotal = calc.totalAmountKes;
      nextBreakdown = calc.nightlyBreakdown;
    }

    const nextPhone = parsed.data.guestPhone
      ? normalizeKenyanPhone(parsed.data.guestPhone) || existing.guestPhone
      : existing.guestPhone;
    const nextCheckInTime = parsed.data.customCheckInTime ?? existing.customCheckInTime;
    const nextCheckOutTime = parsed.data.customCheckOutTime ?? existing.customCheckOutTime;

    const timesChanged =
      nextCheckInTime !== existing.customCheckInTime ||
      nextCheckOutTime !== existing.customCheckOutTime;

    const updated = await db.transaction(async (tx) => {
      const lockIds = Array.from(new Set([existing.unitId, nextUnitId])).sort((a, b) => a - b);
      for (const lockUnitId of lockIds) {
        await acquireUnitBookingLock(tx, lockUnitId);
      }

      if (
        (ACTIVE_BOOKING_STATUSES as readonly string[]).includes(nextStatus) &&
        (datesChanged || nextStatus !== existing.status)
      ) {
        const conflict = await checkRangeConflict(nextUnitId, nextCheckIn, nextCheckOut, id, tx);
        if (conflict) {
          throw new RangeConflictError(conflict);
        }
      }

      const nextHoldExpiresAt =
        nextStatus === 'confirmed' || nextStatus === 'checked_in' || nextStatus === 'cancelled' || nextStatus === 'expired' || nextStatus === 'checked_out'
          ? null
          : existing.holdExpiresAt ?? computeHoldExpiry();

      const [row] = await tx
        .update(bookings)
        .set({
          unitId: nextUnitId,
          checkIn: nextCheckIn,
          checkOut: nextCheckOut,
          nights: nextNights,
          totalAmountKes: nextTotal,
          nightlyBreakdown: nextBreakdown,
          guestName: parsed.data.guestName ?? existing.guestName,
          guestPhone: nextPhone,
          guestEmail:
            parsed.data.guestEmail === undefined
              ? existing.guestEmail
              : parsed.data.guestEmail || null,
          guestCount: parsed.data.guestCount ?? existing.guestCount,
          customCheckInTime: nextCheckInTime,
          customCheckOutTime: nextCheckOutTime,
          status: nextStatus,
          holdExpiresAt: nextHoldExpiresAt,
          cancellationStatus: parsed.data.cancellationStatus ?? existing.cancellationStatus,
          notes: parsed.data.notes === undefined ? existing.notes : parsed.data.notes,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, id))
        .returning();
      return row;
    });

    const justConfirmed =
      existing.status === 'pending_payment' &&
      (updated.status === 'confirmed' || updated.status === 'checked_in');

    if (justConfirmed) {
      void dispatchBookingNotification({
        bookingId: updated.id,
        reference: updated.reference,
        eventType: 'booking_confirmed',
        guestName: updated.guestName,
        guestPhone: updated.guestPhone,
        guestEmail: updated.guestEmail,
        unitName: unitRow.name,
        checkIn: updated.checkIn,
        checkOut: updated.checkOut,
        checkInTime: updated.customCheckInTime,
        checkOutTime: updated.customCheckOutTime,
        totalAmountKes: updated.totalAmountKes,
        paymentLabel: updated.paymentStatus === 'paid' ? 'Paid' : 'Confirmed by host',
        primaryPhone: settings.primaryPhone,
        secondaryPhone: settings.secondaryPhone,
      });
    } else if (timesChanged) {
      void dispatchBookingNotification({
        bookingId: updated.id,
        reference: updated.reference,
        eventType: 'times_updated',
        guestName: updated.guestName,
        guestPhone: updated.guestPhone,
        guestEmail: updated.guestEmail,
        unitName: unitRow.name,
        checkIn: updated.checkIn,
        checkOut: updated.checkOut,
        checkInTime: updated.customCheckInTime,
        checkOutTime: updated.customCheckOutTime,
        totalAmountKes: updated.totalAmountKes,
        paymentLabel: updated.paymentStatus === 'paid' ? 'Paid' : 'Unpaid',
        primaryPhone: settings.primaryPhone,
        secondaryPhone: settings.secondaryPhone,
      });
    }

    const bookingChanges: Record<string, { from: unknown; to: unknown }> = {};
    if (updated.status !== existing.status) {
      bookingChanges['status'] = { from: existing.status, to: updated.status };
    }
    if (updated.unitId !== existing.unitId) {
      bookingChanges['unitId'] = { from: existing.unitId, to: updated.unitId };
    }
    if (updated.checkIn !== existing.checkIn) {
      bookingChanges['checkIn'] = { from: existing.checkIn, to: updated.checkIn };
    }
    if (updated.checkOut !== existing.checkOut) {
      bookingChanges['checkOut'] = { from: existing.checkOut, to: updated.checkOut };
    }
    if (updated.customCheckInTime !== existing.customCheckInTime) {
      bookingChanges['checkInTime'] = {
        from: existing.customCheckInTime,
        to: updated.customCheckInTime,
      };
    }
    if (updated.customCheckOutTime !== existing.customCheckOutTime) {
      bookingChanges['checkOutTime'] = {
        from: existing.customCheckOutTime,
        to: updated.customCheckOutTime,
      };
    }
    if (updated.guestCount !== existing.guestCount) {
      bookingChanges['guestCount'] = { from: existing.guestCount, to: updated.guestCount };
    }
    if (updated.guestName !== existing.guestName) {
      bookingChanges['guestName'] = { from: existing.guestName, to: updated.guestName };
    }
    if (updated.guestPhone !== existing.guestPhone) {
      bookingChanges['guestPhone'] = { from: existing.guestPhone, to: updated.guestPhone };
    }
    if (updated.cancellationStatus !== existing.cancellationStatus) {
      bookingChanges['cancellationStatus'] = {
        from: existing.cancellationStatus,
        to: updated.cancellationStatus,
      };
    }
    if (updated.totalAmountKes !== existing.totalAmountKes) {
      bookingChanges['totalAmountKes'] = {
        from: existing.totalAmountKes,
        to: updated.totalAmountKes,
      };
    }
    if (updated.notes !== existing.notes) {
      bookingChanges['notes'] = { from: existing.notes, to: updated.notes };
    }

    if (Object.keys(bookingChanges).length > 0) {
      let action = 'booking_updated';
      let category: AuditLogCategory = 'booking';
      let summary = `Updated booking ${updated.reference} for ${updated.guestName} (${unitRow.name})`;

      if (existing.status !== 'checked_in' && updated.status === 'checked_in') {
        action = 'check_in_verified';
        category = 'check_in';
        summary = `Verified check-in for ${updated.guestName} (${updated.reference}) in ${unitRow.name}`;
      } else if (existing.status !== 'checked_out' && updated.status === 'checked_out') {
        action = 'check_out_verified';
        category = 'check_in';
        summary = `Verified check-out for ${updated.guestName} (${updated.reference}) from ${unitRow.name}`;
      } else if (existing.status === 'pending_payment' && updated.status === 'confirmed') {
        action = 'booking_approved';
        category = 'booking';
        summary = `Approved booking ${updated.reference} for ${updated.guestName} (${unitRow.name})`;
      } else if (existing.status !== 'cancelled' && updated.status === 'cancelled') {
        action = 'booking_cancelled';
        category = 'booking';
        summary = `Cancelled booking ${updated.reference} for ${updated.guestName} (${unitRow.name})`;
      }

      void recordStaffAuditLog({
        actor: req.staff!,
        action,
        category,
        targetType: 'booking',
        targetId: updated.reference,
        summary,
        details: {
          unit: unitRow.name,
          changes: bookingChanges,
        },
      });
    }

    res.json({
      booking: serializeBookingRow(updated, unitRow.name, settings.freeCancellationHours),
    });
  } catch (error) {
    if (error instanceof RangeConflictError) {
      res.status(409).json({ error: error.message });
      return;
    }
    if (isPgErrorCode(error, '23P01')) {
      res.status(409).json({ error: 'Selected dates overlap an existing active booking.' });
      return;
    }
    console.error('Admin booking update error:', error);
    res.status(500).json({ error: 'Unable to update booking.' });
  }
});

app.post('/api/admin/bookings/:id/record-payment', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const parsed = recordPaymentSchema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Enter a valid payment amount and method.' });
    return;
  }

  try {
    const [existing] = await db
      .select({ booking: bookings, unitName: units.name })
      .from(bookings)
      .innerJoin(units, eq(bookings.unitId, units.id))
      .where(eq(bookings.id, id))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const paidAt = new Date();
    const settings = await getSettings();
    const updated = await db.transaction(async (tx) => {
      await tx.insert(payments).values({
        bookingId: id,
        amountKes: parsed.data.amountKes,
        method: parsed.data.method,
        status: 'verified_paid',
        phoneNumber: existing.booking.guestPhone,
        mpesaReceiptNumber: parsed.data.mpesaReceiptNumber || null,
        resultDesc: `Recorded by ${req.staff!.displayName}`,
        recordedBy: req.staff!.email,
        paidAt,
      });

      const paidSumRows = await tx
        .select({ total: sql<number>`COALESCE(SUM(${payments.amountKes}), 0)::int` })
        .from(payments)
        .where(and(eq(payments.bookingId, id), eq(payments.status, 'verified_paid')));
      const totalPaid = Number(paidSumRows[0]?.total ?? 0);

      const shouldConfirm =
        (parsed.data.confirmBooking || totalPaid >= existing.booking.totalAmountKes) &&
        existing.booking.status === 'pending_payment';

      const [row] = await tx
        .update(bookings)
        .set({
          paymentStatus: totalPaid >= existing.booking.totalAmountKes ? 'paid' : 'pending',
          paymentMethod: parsed.data.method === 'cash' ? 'cash' : parsed.data.method === 'bank' ? 'bank' : 'mpesa',
          status: shouldConfirm ? 'confirmed' : existing.booking.status,
          holdExpiresAt: shouldConfirm || totalPaid >= existing.booking.totalAmountKes ? null : existing.booking.holdExpiresAt,
          updatedAt: paidAt,
        })
        .where(eq(bookings.id, id))
        .returning();
      return row;
    });

    void dispatchBookingNotification({
      bookingId: updated.id,
      reference: updated.reference,
      eventType: 'payment_received',
      guestName: updated.guestName,
      guestPhone: updated.guestPhone,
      guestEmail: updated.guestEmail,
      unitName: existing.unitName,
      checkIn: updated.checkIn,
      checkOut: updated.checkOut,
      checkInTime: updated.customCheckInTime,
      checkOutTime: updated.customCheckOutTime,
      totalAmountKes: updated.totalAmountKes,
      paymentLabel: updated.paymentStatus === 'paid' ? 'Paid (Verified)' : 'Partial payment recorded',
      primaryPhone: settings.primaryPhone,
      secondaryPhone: settings.secondaryPhone,
    });

    const autoConfirmed =
      existing.booking.status === 'pending_payment' && updated.status === 'confirmed';

    void recordStaffAuditLog({
      actor: req.staff!,
      action: 'payment_recorded',
      category: 'payment',
      targetType: 'booking',
      targetId: updated.reference,
      summary: `Recorded ${formatKes(parsed.data.amountKes)} ${parsed.data.method.replace('_', ' ')} payment for ${updated.reference} (${updated.guestName})`,
      details: {
        amountKes: parsed.data.amountKes,
        method: parsed.data.method,
        mpesaReceiptNumber: parsed.data.mpesaReceiptNumber || null,
        paymentStatus: updated.paymentStatus,
        autoConfirmed,
      },
    });

    if (autoConfirmed) {
      void recordStaffAuditLog({
        actor: req.staff!,
        action: 'booking_approved',
        category: 'booking',
        targetType: 'booking',
        targetId: updated.reference,
        summary: `Approved booking ${updated.reference} after payment confirmation (${updated.guestName})`,
        details: {
          unit: existing.unitName,
          changes: { status: { from: existing.booking.status, to: updated.status } },
        },
      });
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Record payment error:', error);
    res.status(500).json({ error: 'Unable to record payment.' });
  }
});

app.post('/api/admin/bookings/:id/send-confirmation', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  try {
    const settings = await getSettings();
    const [row] = await db
      .select({ booking: bookings, unitName: units.name })
      .from(bookings)
      .innerJoin(units, eq(bookings.unitId, units.id))
      .where(eq(bookings.id, id))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const eventType =
      row.booking.status === 'cancelled'
        ? 'booking_cancelled'
        : row.booking.status === 'pending_payment'
          ? 'booking_held'
          : 'booking_confirmed';

    await dispatchBookingNotification({
      bookingId: row.booking.id,
      reference: row.booking.reference,
      eventType,
      guestName: row.booking.guestName,
      guestPhone: row.booking.guestPhone,
      guestEmail: row.booking.guestEmail,
      unitName: row.unitName,
      checkIn: row.booking.checkIn,
      checkOut: row.booking.checkOut,
      checkInTime: row.booking.customCheckInTime,
      checkOutTime: row.booking.customCheckOutTime,
      totalAmountKes: row.booking.totalAmountKes,
      paymentLabel:
        row.booking.paymentStatus === 'paid'
          ? 'Paid'
          : row.booking.status === 'pending_payment'
            ? 'Awaiting approval or payment (2-hour hold)'
            : 'Confirmed by host',
      primaryPhone: settings.primaryPhone,
      secondaryPhone: settings.secondaryPhone,
      holdExpiresAt: row.booking.holdExpiresAt ? row.booking.holdExpiresAt.toISOString() : null,
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Resend notification error:', error);
    res.status(500).json({ error: 'Unable to send confirmation.' });
  }
});

app.get('/api/admin/calendar', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  try {
    await expireOverdueHolds();
    const settings = await getSettings();
    const monthParam =
      typeof req.query['month'] === 'string' && /^\d{4}-\d{2}$/.test(req.query['month'])
        ? req.query['month']
        : getNairobiTodayIso().slice(0, 7);

    const from = `${monthParam}-01`;
    const [y, m] = monthParam.split('-').map(Number);
    const nextMonthDate = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);

    const [unitList, bookingRows, blockRows] = await Promise.all([
      getUnitsWithPhotos(false),
      db
        .select({ booking: bookings, unitName: units.name })
        .from(bookings)
        .innerJoin(units, eq(bookings.unitId, units.id))
        .where(
          and(
            inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES, 'checked_out']),
            lt(bookings.checkIn, nextMonthDate),
            gt(bookings.checkOut, from),
          ),
        ),
      db
        .select({ block: blockedDates, unitName: units.name })
        .from(blockedDates)
        .innerJoin(units, eq(blockedDates.unitId, units.id))
        .where(and(lt(blockedDates.startDate, nextMonthDate), gt(blockedDates.endDate, from))),
    ]);

    res.json({
      month: monthParam,
      units: unitList,
      bookings: bookingRows.map((r) =>
        serializeBookingRow(r.booking, r.unitName, settings.freeCancellationHours),
      ),
      blocks: blockRows.map((r) => ({
        ...r.block,
        unitName: r.unitName,
        createdAt: r.block.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Admin calendar error:', error);
    res.status(500).json({ error: 'Unable to load calendar.' });
  }
});

app.post('/api/admin/blocks', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  const parsed = blockSchema.safeParse(req.body);
  if (!parsed.success || parsed.data.endDate <= parsed.data.startDate) {
    res.status(400).json({ error: 'Select a valid unit and date range to block.' });
    return;
  }

  try {
    const created = await db.transaction(async (tx) => {
      await acquireUnitBookingLock(tx, parsed.data.unitId);
      const conflict = await checkRangeConflict(
        parsed.data.unitId,
        parsed.data.startDate,
        parsed.data.endDate,
        undefined,
        tx,
      );
      if (conflict) {
        throw new RangeConflictError('Cannot block dates that already contain an active booking or block.');
      }

      const [row] = await tx
        .insert(blockedDates)
        .values({
          unitId: parsed.data.unitId,
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate,
          reason: parsed.data.reason,
          createdBy: req.staff!.email,
        })
        .returning();
      return row;
    });

    res.status(201).json({ block: { ...created, createdAt: created.createdAt.toISOString() } });
  } catch (error) {
    if (error instanceof RangeConflictError) {
      res.status(409).json({ error: error.message });
      return;
    }
    if (isPgErrorCode(error, '23P01')) {
      res.status(409).json({ error: 'Selected dates overlap an existing blocked period.' });
      return;
    }
    console.error('Block dates error:', error);
    res.status(500).json({ error: 'Unable to block dates.' });
  }
});

app.delete('/api/admin/blocks/:id', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid block ID.' });
    return;
  }
  try {
    await db.delete(blockedDates).where(eq(blockedDates.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Unblock dates error:', error);
    res.status(500).json({ error: 'Unable to remove blocked dates.' });
  }
});

// Units & photos
app.get('/api/admin/units', requireAuth, requireStaff, async (_req: AuthRequest, res: Response) => {
  try {
    const unitList = await getUnitsWithPhotos(false);
    res.json({ units: unitList });
  } catch (error) {
    console.error('Admin units error:', error);
    res.status(500).json({ error: 'Unable to load units.' });
  }
});

app.post('/api/admin/units', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  const parsed = unitCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all unit details and nightly rates.' });
    return;
  }
  try {
    const baseSlug = slugify(parsed.data.name) || `unit-${Date.now()}`;
    const slug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;
    const [created] = await db
      .insert(units)
      .values({ ...parsed.data, slug, sortOrder: 10 })
      .returning();
    res.status(201).json({ unit: { ...created, photos: [] } });
  } catch (error) {
    console.error('Create unit error:', error);
    res.status(500).json({ error: 'Unable to create unit.' });
  }
});

app.patch('/api/admin/units/:id', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const parsed = unitCreateSchema.partial().safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid unit update data.' });
    return;
  }
  try {
    const [updated] = await db
      .update(units)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(units.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Unit not found.' });
      return;
    }
    res.json({ unit: updated });
  } catch (error) {
    console.error('Update unit error:', error);
    res.status(500).json({ error: 'Unable to update unit.' });
  }
});

app.delete('/api/admin/units/:id', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  try {
    const existingBookings = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(eq(bookings.unitId, id))
      .limit(1);
    if (existingBookings.length > 0) {
      res.status(409).json({
        error: 'This unit has booking history. Hide it (set Inactive) instead of deleting it.',
      });
      return;
    }
    await db.delete(units).where(eq(units.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete unit error:', error);
    res.status(500).json({ error: 'Unable to delete unit.' });
  }
});

app.post('/api/admin/units/:id/photos', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  const unitId = Number(req.params['id']);
  const dataUrl = String(req.body?.dataUrl ?? '');
  const caption = String(req.body?.caption ?? '').trim().slice(0, 140);
  const isCover = Boolean(req.body?.isCover);

  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!Number.isInteger(unitId) || unitId <= 0 || !match) {
    res.status(400).json({ error: 'Upload a valid JPG, PNG, or WebP image (under 3 MB).' });
    return;
  }

  const mimeType = match[1];
  const base64Data = match[2];
  const byteLength = Math.floor((base64Data.length * 3) / 4);
  if (byteLength > 3 * 1024 * 1024) {
    res.status(400).json({ error: 'Image must be smaller than 3 MB for fast mobile loading.' });
    return;
  }

  try {
    if (isCover) {
      await db.update(unitPhotos).set({ isCover: false }).where(eq(unitPhotos.unitId, unitId));
    }
    const [photo] = await db
      .insert(unitPhotos)
      .values({
        unitId,
        url: '',
        imageData: base64Data,
        mimeType,
        caption,
        isCover,
        sortOrder: 10,
      })
      .returning({
        id: unitPhotos.id,
        unitId: unitPhotos.unitId,
        caption: unitPhotos.caption,
        isCover: unitPhotos.isCover,
        sortOrder: unitPhotos.sortOrder,
      });

    res.status(201).json({ photo: { ...photo, url: `/api/media/${photo.id}` } });
  } catch (error) {
    console.error('Upload photo error:', error);
    res.status(500).json({ error: 'Unable to save photo.' });
  }
});

app.patch('/api/admin/photos/:photoId/cover', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  const photoId = Number(req.params['photoId']);
  try {
    const [photo] = await db.select().from(unitPhotos).where(eq(unitPhotos.id, photoId)).limit(1);
    if (!photo) {
      res.status(404).json({ error: 'Photo not found.' });
      return;
    }
    await db.update(unitPhotos).set({ isCover: false }).where(eq(unitPhotos.unitId, photo.unitId));
    await db.update(unitPhotos).set({ isCover: true }).where(eq(unitPhotos.id, photoId));
    res.json({ ok: true });
  } catch (error) {
    console.error('Cover update error:', error);
    res.status(500).json({ error: 'Unable to set cover photo.' });
  }
});

app.delete('/api/admin/photos/:photoId', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  const photoId = Number(req.params['photoId']);
  try {
    await db.delete(unitPhotos).where(eq(unitPhotos.id, photoId));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete photo error:', error);
    res.status(500).json({ error: 'Unable to delete photo.' });
  }
});

// Seasonal / holiday pricing
app.get('/api/admin/seasonal-rates', requireAuth, requireStaff, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        id: seasonalRates.id,
        unitId: seasonalRates.unitId,
        label: seasonalRates.label,
        startDate: seasonalRates.startDate,
        endDate: seasonalRates.endDate,
        nightlyRateKes: seasonalRates.nightlyRateKes,
        unitName: units.name,
      })
      .from(seasonalRates)
      .leftJoin(units, eq(seasonalRates.unitId, units.id))
      .orderBy(asc(seasonalRates.startDate));
    res.json({ seasonalRates: rows });
  } catch (error) {
    console.error('Seasonal rates error:', error);
    res.status(500).json({ error: 'Unable to load seasonal rates.' });
  }
});

app.post('/api/admin/seasonal-rates', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  const parsed = seasonalRateSchema.safeParse(req.body);
  if (!parsed.success || parsed.data.endDate <= parsed.data.startDate) {
    res.status(400).json({ error: 'Provide a valid holiday label, dates, and nightly rate.' });
    return;
  }
  try {
    const [created] = await db
      .insert(seasonalRates)
      .values({
        unitId: parsed.data.unitId ?? null,
        label: parsed.data.label,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        nightlyRateKes: parsed.data.nightlyRateKes,
      })
      .returning();
    res.status(201).json({ seasonalRate: created });
  } catch (error) {
    console.error('Create seasonal rate error:', error);
    res.status(500).json({ error: 'Unable to save holiday rate.' });
  }
});

app.delete('/api/admin/seasonal-rates/:id', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  try {
    await db.delete(seasonalRates).where(eq(seasonalRates.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete seasonal rate error:', error);
    res.status(500).json({ error: 'Unable to delete holiday rate.' });
  }
});

// Payments, guests & notifications
app.get('/api/admin/payments', requireAuth, requireStaff, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        payment: payments,
        bookingReference: bookings.reference,
        guestName: bookings.guestName,
        unitName: units.name,
      })
      .from(payments)
      .innerJoin(bookings, eq(payments.bookingId, bookings.id))
      .innerJoin(units, eq(bookings.unitId, units.id))
      .orderBy(desc(payments.createdAt))
      .limit(300);

    res.json({
      payments: rows.map((r) => ({
        id: r.payment.id,
        bookingId: r.payment.bookingId,
        bookingReference: r.bookingReference,
        guestName: r.guestName,
        unitName: r.unitName,
        amountKes: r.payment.amountKes,
        method: r.payment.method,
        status: r.payment.status,
        phoneNumber: r.payment.phoneNumber,
        merchantRequestId: r.payment.merchantRequestId,
        checkoutRequestId: r.payment.checkoutRequestId,
        mpesaReceiptNumber: r.payment.mpesaReceiptNumber,
        resultDesc: r.payment.resultDesc,
        recordedBy: r.payment.recordedBy,
        paidAt: r.payment.paidAt ? r.payment.paidAt.toISOString() : null,
        createdAt: r.payment.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Payments fetch error:', error);
    res.status(500).json({ error: 'Unable to load payment records.' });
  }
});

app.get('/api/admin/guests', requireAuth, requireStaff, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({ booking: bookings, unitName: units.name })
      .from(bookings)
      .innerJoin(units, eq(bookings.unitId, units.id))
      .orderBy(desc(bookings.checkIn));

    const map: Record<string, GuestSummary> = {};
    for (const r of rows) {
      const key = r.booking.guestPhone;
      if (!map[key]) {
        map[key] = {
          phone: key,
          name: r.booking.guestName,
          email: r.booking.guestEmail,
          totalStays: 0,
          completedStays: 0,
          totalSpentKes: 0,
          lastCheckIn: r.booking.checkIn,
          lastUnitName: r.unitName,
        };
      }
      map[key].totalStays += 1;
      if (r.booking.status === 'checked_out' || r.booking.status === 'confirmed' || r.booking.status === 'checked_in') {
        map[key].completedStays += 1;
      }
      if (r.booking.paymentStatus === 'paid') {
        map[key].totalSpentKes += r.booking.totalAmountKes;
      }
    }

    res.json({ guests: Object.values(map) });
  } catch (error) {
    console.error('Guests fetch error:', error);
    res.status(500).json({ error: 'Unable to load guest directory.' });
  }
});

app.get('/api/admin/notifications', requireAuth, requireStaff, async (_req: AuthRequest, res: Response) => {
  try {
    const logs = await getNotificationLogsWithRefs(100);
    res.json({ notifications: logs });
  } catch (error) {
    console.error('Notification log error:', error);
    res.status(500).json({ error: 'Unable to load notification logs.' });
  }
});

// Guest review moderation (Owner & Caretaker)
app.get('/api/admin/reviews', requireAuth, requireStaff, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(guestReviews)
      .orderBy(asc(guestReviews.isApproved), desc(guestReviews.createdAt))
      .limit(200);
    res.json({
      reviews: rows.map((r) => ({
        id: r.id,
        guestName: r.guestName,
        unitName: r.unitName,
        rating: r.rating,
        comment: r.comment,
        stayLabel: r.stayLabel,
        isApproved: r.isApproved,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Admin reviews list error:', error);
    res.status(500).json({ error: 'Unable to load guest reviews.' });
  }
});

const bulkReviewsSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(200),
  isApproved: z.boolean(),
});

app.post('/api/admin/reviews/bulk', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  const parsed = bulkReviewsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide one or more valid review IDs and an approval status.' });
    return;
  }

  const uniqueIds = Array.from(new Set(parsed.data.ids));
  try {
    const updatedRows = await db
      .update(guestReviews)
      .set({ isApproved: parsed.data.isApproved })
      .where(inArray(guestReviews.id, uniqueIds))
      .returning();

    if (updatedRows.length === 0) {
      res.status(404).json({ error: 'No matching reviews found.' });
      return;
    }

    const action = parsed.data.isApproved ? 'reviews_bulk_approved' : 'reviews_bulk_hidden';
    const verb = parsed.data.isApproved ? 'Approved' : 'Hid';
    void recordStaffAuditLog({
      actor: req.staff!,
      action,
      category: 'review',
      targetType: 'review',
      targetId: `${updatedRows.length} reviews`,
      summary: `${verb} ${updatedRows.length} guest ${updatedRows.length === 1 ? 'review' : 'reviews'} in bulk`,
      details: {
        isApproved: parsed.data.isApproved,
        count: updatedRows.length,
        reviewIds: updatedRows.map((r) => r.id),
      },
    });

    res.json({
      reviews: updatedRows.map((r) => ({
        id: r.id,
        guestName: r.guestName,
        unitName: r.unitName,
        rating: r.rating,
        comment: r.comment,
        stayLabel: r.stayLabel,
        isApproved: r.isApproved,
        createdAt: r.createdAt.toISOString(),
      })),
      updatedCount: updatedRows.length,
    });
  } catch (error) {
    console.error('Admin bulk review moderation error:', error);
    res.status(500).json({ error: 'Unable to update selected reviews.' });
  }
});

app.patch('/api/admin/reviews/:id', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0 || typeof req.body?.isApproved !== 'boolean') {
    res.status(400).json({ error: 'Valid review ID and isApproved boolean are required.' });
    return;
  }
  try {
    const [updated] = await db
      .update(guestReviews)
      .set({ isApproved: req.body.isApproved })
      .where(eq(guestReviews.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Review not found.' });
      return;
    }
    void recordStaffAuditLog({
      actor: req.staff!,
      action: updated.isApproved ? 'review_approved' : 'review_hidden',
      category: 'review',
      targetType: 'review',
      targetId: updated.id,
      summary: `${updated.isApproved ? 'Approved' : 'Hid'} guest review by ${updated.guestName} (${updated.unitName}, ${updated.rating}★)`,
      details: {
        guestName: updated.guestName,
        unitName: updated.unitName,
        rating: updated.rating,
        isApproved: updated.isApproved,
      },
    });

    res.json({
      review: {
        id: updated.id,
        guestName: updated.guestName,
        unitName: updated.unitName,
        rating: updated.rating,
        comment: updated.comment,
        stayLabel: updated.stayLabel,
        isApproved: updated.isApproved,
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Admin review moderation error:', error);
    res.status(500).json({ error: 'Unable to update review status.' });
  }
});

app.delete('/api/admin/reviews/:id', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid review ID.' });
    return;
  }
  try {
    const [deleted] = await db
      .delete(guestReviews)
      .where(eq(guestReviews.id, id))
      .returning({
        id: guestReviews.id,
        guestName: guestReviews.guestName,
        unitName: guestReviews.unitName,
        rating: guestReviews.rating,
      });
    if (!deleted) {
      res.status(404).json({ error: 'Review not found.' });
      return;
    }

    void recordStaffAuditLog({
      actor: req.staff!,
      action: 'review_deleted',
      category: 'review',
      targetType: 'review',
      targetId: deleted.id,
      summary: `Deleted guest review by ${deleted.guestName} (${deleted.unitName}, ${deleted.rating}★)`,
      details: {
        guestName: deleted.guestName,
        unitName: deleted.unitName,
        rating: deleted.rating,
      },
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Admin review delete error:', error);
    res.status(500).json({ error: 'Unable to delete review.' });
  }
});

// Staff accounts (Owner only)
app.get('/api/admin/staff', requireAuth, requireOwner, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(staffUsers).orderBy(asc(staffUsers.id));
    res.json({
      staff: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    });
  } catch (error) {
    console.error('Staff list error:', error);
    res.status(500).json({ error: 'Unable to load staff accounts.' });
  }
});

app.post('/api/admin/staff', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  const parsed = staffSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid email, name, and role.' });
    return;
  }
  try {
    const [created] = await db
      .insert(staffUsers)
      .values({
        email: parsed.data.email.toLowerCase(),
        displayName: parsed.data.displayName,
        role: parsed.data.role,
        isActive: true,
      })
      .returning();
    void recordStaffAuditLog({
      actor: req.staff!,
      action: 'staff_invited',
      category: 'staff',
      targetType: 'staff',
      targetId: created.email,
      summary: `Invited ${created.displayName} (${created.email}) as ${created.role}`,
      details: {
        email: created.email,
        displayName: created.displayName,
        role: created.role,
      },
    });

    res.status(201).json({ member: { ...created, createdAt: created.createdAt.toISOString() } });
  } catch (error) {
    if (isPgErrorCode(error, '23505')) {
      res.status(409).json({ error: 'A staff account with that email already exists.' });
      return;
    }
    console.error('Invite staff error:', error);
    res.status(500).json({ error: 'Unable to invite staff member.' });
  }
});

app.patch('/api/admin/staff/:id', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const role = req.body?.role === 'owner' ? 'owner' : req.body?.role === 'caretaker' ? 'caretaker' : undefined;
  const isActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : undefined;
  try {
    if (id === req.staff!.id && (role === 'caretaker' || isActive === false)) {
      res.status(400).json({ error: 'You cannot remove your own owner access.' });
      return;
    }
    const [before] = await db.select().from(staffUsers).where(eq(staffUsers.id, id)).limit(1);
    const [updated] = await db
      .update(staffUsers)
      .set({
        ...(role ? { role } : {}),
        ...(isActive !== undefined ? { isActive } : {}),
      })
      .where(eq(staffUsers.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }

    const staffChanges: Record<string, { from: unknown; to: unknown }> = {};
    if (before && before.role !== updated.role) {
      staffChanges['role'] = { from: before.role, to: updated.role };
    }
    if (before && before.isActive !== updated.isActive) {
      staffChanges['isActive'] = { from: before.isActive, to: updated.isActive };
    }
    if (Object.keys(staffChanges).length > 0) {
      void recordStaffAuditLog({
        actor: req.staff!,
        action: 'staff_updated',
        category: 'staff',
        targetType: 'staff',
        targetId: updated.email,
        summary: `Updated staff access for ${updated.displayName} (${updated.email})`,
        details: { changes: staffChanges },
      });
    }

    res.json({ member: { ...updated, createdAt: updated.createdAt.toISOString() } });
  } catch (error) {
    console.error('Update staff error:', error);
    res.status(500).json({ error: 'Unable to update staff account.' });
  }
});

app.delete('/api/admin/staff/:id', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (id === req.staff!.id) {
    res.status(400).json({ error: 'You cannot delete your own account.' });
    return;
  }
  try {
    const [deleted] = await db
      .delete(staffUsers)
      .where(eq(staffUsers.id, id))
      .returning({
        id: staffUsers.id,
        email: staffUsers.email,
        displayName: staffUsers.displayName,
        role: staffUsers.role,
      });
    if (!deleted) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }

    void recordStaffAuditLog({
      actor: req.staff!,
      action: 'staff_removed',
      category: 'staff',
      targetType: 'staff',
      targetId: deleted.email,
      summary: `Removed staff account ${deleted.displayName} (${deleted.email})`,
      details: { email: deleted.email, role: deleted.role },
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Delete staff error:', error);
    res.status(500).json({ error: 'Unable to remove staff member.' });
  }
});

// Settings
app.get('/api/admin/settings', requireAuth, requireStaff, async (_req: AuthRequest, res: Response) => {
  try {
    const settings = await getSettings();
    res.json({
      settings,
      integrations: {
        smsConfigured: isSmsConfigured(),
        emailConfigured: isEmailConfigured(),
        mpesaConfigured: isMpesaConfigured(),
        mpesaEnv: getMpesaEnv(),
      },
    });
  } catch (error) {
    console.error('Settings load error:', error);
    res.status(500).json({ error: 'Unable to load settings.' });
  }
});

app.patch('/api/admin/settings', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  const parsed = settingsPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings values.' });
    return;
  }
  try {
    const current = await getSettings();
    const [updated] = await db
      .update(propertySettings)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(propertySettings.id, current.id))
      .returning();
    const settingChanges: Record<string, { from: unknown; to: unknown }> = {};
    const changedLabels: string[] = [];
    for (const [key, nextVal] of Object.entries(parsed.data)) {
      if (nextVal === undefined) continue;
      const prevVal = (current as unknown as Record<string, unknown>)[key];
      if (JSON.stringify(prevVal) !== JSON.stringify(nextVal)) {
        settingChanges[key] = { from: prevVal ?? null, to: nextVal };
        changedLabels.push(key.replace(/([A-Z])/g, ' $1').trim().toLowerCase());
      }
    }

    if (changedLabels.length > 0) {
      const preview =
        changedLabels.length <= 3
          ? changedLabels.join(', ')
          : `${changedLabels.slice(0, 3).join(', ')} (+${changedLabels.length - 3} more)`;
      void recordStaffAuditLog({
        actor: req.staff!,
        action: 'settings_updated',
        category: 'settings',
        targetType: 'settings',
        targetId: String(updated.id),
        summary: `Updated property settings: ${preview}`,
        details: { changes: settingChanges },
      });
    }

    res.json({ settings: updated });
  } catch (error) {
    console.error('Settings update error:', error);
    res.status(500).json({ error: 'Unable to save settings.' });
  }
});

// Staff audit log (read-only)
const ALLOWED_AUDIT_CATEGORIES = new Set<AuditLogCategory>([
  'check_in',
  'booking',
  'payment',
  'review',
  'settings',
  'staff',
]);

app.get('/api/admin/audit-logs', requireAuth, requireStaff, async (req: AuthRequest, res: Response) => {
  try {
    const rawCategory = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
    const rawQuery = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    const rawLimit = Number(req.query['limit']);
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(300, Math.floor(rawLimit)))
      : 150;

    const conditions = [];
    if (rawCategory && ALLOWED_AUDIT_CATEGORIES.has(rawCategory as AuditLogCategory)) {
      conditions.push(eq(staffAuditLogs.category, rawCategory));
    }
    if (rawQuery) {
      const escaped = rawQuery.replace(/[\\%_]/g, '\\$&');
      const pattern = `%${escaped}%`;
      conditions.push(
        or(
          ilike(staffAuditLogs.summary, pattern),
          ilike(staffAuditLogs.actorName, pattern),
          ilike(staffAuditLogs.actorEmail, pattern),
          ilike(staffAuditLogs.targetId, pattern),
          ilike(staffAuditLogs.action, pattern),
        ),
      );
    }

    const baseQuery = db.select().from(staffAuditLogs);
    const filteredQuery = conditions.length > 0 ? baseQuery.where(and(...conditions)) : baseQuery;

    const [rows, countRows] = await Promise.all([
      filteredQuery.orderBy(desc(staffAuditLogs.createdAt), desc(staffAuditLogs.id)).limit(limit),
      db
        .select({
          total: sql<number>`COUNT(*)::int`,
          checkIns: sql<number>`COUNT(*) FILTER (WHERE ${staffAuditLogs.action} IN ('check_in_verified', 'check_out_verified'))::int`,
          approvals: sql<number>`COUNT(*) FILTER (WHERE ${staffAuditLogs.action} = 'booking_approved')::int`,
          settingsChanges: sql<number>`COUNT(*) FILTER (WHERE ${staffAuditLogs.category} = 'settings')::int`,
        })
        .from(staffAuditLogs),
    ]);

    const c = countRows[0];
    res.json({
      logs: rows.map((row) => ({
        id: row.id,
        actorEmail: row.actorEmail,
        actorName: row.actorName,
        actorRole: row.actorRole as 'owner' | 'caretaker',
        action: row.action,
        category: row.category as AuditLogCategory,
        targetType: row.targetType,
        targetId: row.targetId,
        summary: row.summary,
        details: (row.details as Record<string, unknown> | null) ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
      counts: {
        total: Number(c?.total ?? 0),
        checkIns: Number(c?.checkIns ?? 0),
        approvals: Number(c?.approvals ?? 0),
        settingsChanges: Number(c?.settingsChanges ?? 0),
      },
    });
  } catch (error) {
    console.error('Admin audit log fetch error:', error);
    res.status(500).json({ error: 'Unable to load staff audit log.' });
  }
});

// Safe CSV exports
app.get('/api/admin/export/bookings.csv', requireAuth, requireStaff, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({ booking: bookings, unitName: units.name })
      .from(bookings)
      .innerJoin(units, eq(bookings.unitId, units.id))
      .orderBy(desc(bookings.createdAt));

    const header = [
      'Reference',
      'Unit',
      'Guest Name',
      'Phone',
      'Email',
      'Check-in Date',
      'Check-in Time',
      'Check-out Date',
      'Check-out Time',
      'Nights',
      'Guests',
      'Status',
      'Payment Status',
      'Payment Method',
      'Total (KES)',
      'Source',
      'Notes',
    ]
      .map(sanitizeCsvCell)
      .join(',');

    const lines = rows.map(({ booking: b, unitName }) =>
      [
        b.reference,
        unitName,
        b.guestName,
        b.guestPhone,
        b.guestEmail ?? '',
        b.checkIn,
        b.customCheckInTime,
        b.checkOut,
        b.customCheckOutTime,
        b.nights,
        b.guestCount,
        b.status,
        b.paymentStatus,
        b.paymentMethod,
        b.totalAmountKes,
        b.source,
        b.notes ?? '',
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sondip-bookings-${getNairobiTodayIso()}.csv"`,
    );
    res.send([header, ...lines].join('\r\n'));
  } catch (error) {
    console.error('CSV export error:', error);
    res.status(500).json({ error: 'Unable to export bookings CSV.' });
  }
});

app.get('/api/admin/export/payments.csv', requireAuth, requireStaff, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        payment: payments,
        reference: bookings.reference,
        guestName: bookings.guestName,
        unitName: units.name,
      })
      .from(payments)
      .innerJoin(bookings, eq(payments.bookingId, bookings.id))
      .innerJoin(units, eq(bookings.unitId, units.id))
      .orderBy(desc(payments.createdAt));

    const header = [
      'Payment ID',
      'Booking Ref',
      'Guest',
      'Unit',
      'Amount (KES)',
      'Method',
      'Status',
      'Payment / Receipt Ref',
      'Phone',
      'Recorded By',
      'Paid At',
      'Description',
    ]
      .map(sanitizeCsvCell)
      .join(',');

    const lines = rows.map(({ payment: p, reference, guestName, unitName }) =>
      [
        p.id,
        reference,
        guestName,
        unitName,
        p.amountKes,
        p.method,
        p.status,
        p.mpesaReceiptNumber ?? '',
        p.phoneNumber ?? '',
        p.recordedBy ?? '',
        p.paidAt ? p.paidAt.toISOString() : '',
        p.resultDesc ?? '',
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sondip-payments-${getNairobiTodayIso()}.csv"`,
    );
    res.send([header, ...lines].join('\r\n'));
  } catch (error) {
    console.error('Payments CSV export error:', error);
    res.status(500).json({ error: 'Unable to export payments CSV.' });
  }
});

// ---------------------------------------------------------------------------
// Vite middleware (dev) / static dist serving (prod)
// ---------------------------------------------------------------------------

async function startServer() {
  const PORT = Number(process.env['PORT'] || 3000);
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    // AI Studio's preview proxy does not forward Vite's HMR WebSocket port (24678).
    if (!process.env['DISABLE_HMR']) {
      process.env['DISABLE_HMR'] = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    if (process.env['DISABLE_HMR'] === 'true') {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed?.code) {
            next();
            return;
          }
          const code = transformed.code
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR WebSocket disabled in preview proxy */',
            )
            .replace(
              'else throw new SendBeforeConnectError("send was called before connect");',
              'else return;',
            )
            .replace(
              'await invokeableTransport.send(data);',
              'return;',
            );
          res.type('application/javascript').send(code);
        } catch (err) {
          next(err);
        }
      });
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sondip Air BnB server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
