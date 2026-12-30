import { and, asc, desc, eq, gt, inArray, lt, ne, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  blockedDates,
  bookings,
  notificationsLog,
  payments,
  propertySettings,
  seasonalRates,
  unitPhotos,
  units,
} from './schema.ts';
import { isFreeCancellationEligible } from '../lib/pricing.ts';
import type {
  BookingRecord,
  DateRangeItem,
  PropertySettings,
  Unit,
  UnitPhoto,
} from '../types.ts';

export const ACTIVE_BOOKING_STATUSES = ['pending_payment', 'confirmed', 'checked_in'] as const;

let seedCompleted = false;

export function isPgErrorCode(err: unknown, code: string): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; cause?: { code?: string } };
  return e.code === code || e.cause?.code === code;
}

export async function expireOverdueHolds(): Promise<number> {
  try {
    const expired = await db
      .update(bookings)
      .set({
        status: 'expired',
        paymentStatus: 'unpaid',
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(bookings.status, 'pending_payment'),
          lt(bookings.holdExpiresAt, new Date()),
        ),
      )
      .returning({ id: bookings.id });

    if (expired.length > 0) {
      const ids = expired.map((b) => b.id);
      await db
        .update(payments)
        .set({
          status: 'failed',
          resultDesc: 'Hold expired after 2 hours without staff approval or confirmed payment.',
        })
        .where(and(inArray(payments.bookingId, ids), eq(payments.status, 'initiated')));
    }
    return expired.length;
  } catch (error) {
    console.error('Hold expiration sweep error:', error);
    return 0;
  }
}

export async function ensureSeedData(): Promise<void> {
  if (seedCompleted) return;
  try {
    const existingSettings = await db.select().from(propertySettings).limit(1);
    if (existingSettings.length === 0) {
      await db.insert(propertySettings).values({
        propertyName: 'Sondeep Air BnB',
        tagline: 'Your comfortable home away from home.',
        locationLabel: 'Kimathi, Nyeri, Kenya — Near the Seminary',
        primaryPhone: '0727 774 419',
        secondaryPhone: '0115 868 897',
        defaultCheckInTime: '14:00',
        defaultCheckOutTime: '10:00',
        freeCancellationHours: 24,
        weekendDays: [5, 6],
        mapLat: -0.4083,
        mapLng: 36.9176,
        mpesaMode: 'manual',
        directionsNote:
          'Located in Kimathi, Nyeri, near the Seminary. Quiet gated compound with on-site parking. Call or WhatsApp 0727 774 419 or 0115 868 897 for gate directions and arrival assistance.',
      });
    }

    const existingUnits = await db.select({ id: units.id }).from(units).limit(1);
    if (existingUnits.length === 0) {
      const [bedsitter] = await db
        .insert(units)
        .values({
          name: 'Bedsitter',
          slug: 'bedsitter',
          summary: 'Bright self-contained studio ideal for solo travelers or couples.',
          description:
            'A spotless, quiet self-contained bedsitter featuring a comfortable double bed with fresh crisp linens, a tidy kitchenette with electric kettle and utensils, private hot-shower bathroom, fast Wi-Fi, and peaceful garden access minutes from the Seminary.',
          maxGuests: 2,
          bedrooms: 1,
          bathrooms: 1,
          baseRateKes: 2000,
          weekendRateKes: 2000,
          amenities: [
            'High-speed Wi-Fi',
            'Hot shower',
            'Kitchenette & kettle',
            'Fresh linens & towels',
            'Secure gated parking',
            'Smart TV',
          ],
          isActive: true,
          sortOrder: 1,
        })
        .returning();

      const [twoBed] = await db
        .insert(units)
        .values({
          name: 'Two-Bedroom',
          slug: 'two-bedroom',
          summary: 'Spacious furnished apartment perfect for families or visiting groups.',
          description:
            'Our generously sized two-bedroom home offers a sunlit lounge overlooking lush Nyeri greenery, two serene bedrooms with plush bedding, a fully equipped kitchen, modern dining space, hot showers, reliable Wi-Fi, and free secure compound parking.',
          maxGuests: 4,
          bedrooms: 2,
          bathrooms: 2,
          baseRateKes: 6000,
          weekendRateKes: 6000,
          amenities: [
            'High-speed Wi-Fi',
            'Full kitchen & fridge',
            '2 private bedrooms',
            'Spacious living room',
            'Hot showers',
            'Smart TV',
            'Secure gated parking',
            'Garden seating',
          ],
          isActive: true,
          sortOrder: 2,
        })
        .returning();

      if (bedsitter) {
        await db.insert(unitPhotos).values([
          {
            unitId: bedsitter.id,
            url: '/src/assets/images/bedsitter_suite_1798559009847.jpg',
            caption: 'Spotless Bedsitter studio interior with kitchenette',
            isCover: true,
            sortOrder: 1,
          },
          {
            unitId: bedsitter.id,
            url: '/src/assets/images/nyeri_garden_courtyard_1798559010954.jpg',
            caption: 'Quiet gated courtyard and garden seating',
            isCover: false,
            sortOrder: 2,
          },
        ]);
      }

      if (twoBed) {
        await db.insert(unitPhotos).values([
          {
            unitId: twoBed.id,
            url: '/src/assets/images/two_bedroom_living_1798559009872.jpg',
            caption: 'Sunlit Two-Bedroom living lounge overlooking Nyeri greens',
            isCover: true,
            sortOrder: 1,
          },
          {
            unitId: twoBed.id,
            url: '/src/assets/images/two_bedroom_master_1798559010440.jpg',
            caption: 'Master bedroom with crisp linens and brass reading lights',
            isCover: false,
            sortOrder: 2,
          },
          {
            unitId: twoBed.id,
            url: '/src/assets/images/nyeri_garden_courtyard_1798559010954.jpg',
            caption: 'Peaceful gated garden compound',
            isCover: false,
            sortOrder: 3,
          },
        ]);
      }
    }

    seedCompleted = true;
  } catch (error) {
    console.error('Seed check error:', error);
    // Do not latch seedCompleted on transient DB error
  }
}

export async function getSettings(): Promise<PropertySettings> {
  await ensureSeedData();
  const [row] = await db.select().from(propertySettings).limit(1);
  if (!row) {
    throw new Error('Property settings not initialized.');
  }
  return {
    id: row.id,
    propertyName: row.propertyName,
    tagline: row.tagline,
    locationLabel: row.locationLabel,
    primaryPhone: row.primaryPhone,
    secondaryPhone: row.secondaryPhone,
    defaultCheckInTime: row.defaultCheckInTime,
    defaultCheckOutTime: row.defaultCheckOutTime,
    freeCancellationHours: row.freeCancellationHours,
    weekendDays: Array.isArray(row.weekendDays) ? row.weekendDays : [5, 6],
    mapLat: row.mapLat,
    mapLng: row.mapLng,
    directionsNote: row.directionsNote,
  };
}

export async function getUnitsWithPhotos(activeOnly = false): Promise<Unit[]> {
  await ensureSeedData();
  const unitRows = activeOnly
    ? await db
        .select()
        .from(units)
        .where(eq(units.isActive, true))
        .orderBy(asc(units.sortOrder), asc(units.id))
    : await db.select().from(units).orderBy(asc(units.sortOrder), asc(units.id));

  const photoRows = await db
    .select({
      id: unitPhotos.id,
      unitId: unitPhotos.unitId,
      url: unitPhotos.url,
      imageData: unitPhotos.imageData,
      caption: unitPhotos.caption,
      isCover: unitPhotos.isCover,
      sortOrder: unitPhotos.sortOrder,
    })
    .from(unitPhotos)
    .orderBy(desc(unitPhotos.isCover), asc(unitPhotos.sortOrder), asc(unitPhotos.id));

  const photosByUnit: Record<number, UnitPhoto[]> = {};
  for (const p of photoRows) {
    const resolvedUrl = p.imageData ? `/api/media/${p.id}` : p.url;
    if (!photosByUnit[p.unitId]) photosByUnit[p.unitId] = [];
    photosByUnit[p.unitId].push({
      id: p.id,
      unitId: p.unitId,
      url: resolvedUrl,
      caption: p.caption,
      isCover: p.isCover,
      sortOrder: p.sortOrder,
    });
  }

  return unitRows.map((u) => ({
    id: u.id,
    name: u.name,
    slug: u.slug,
    summary: u.summary,
    description: u.description,
    maxGuests: u.maxGuests,
    bedrooms: u.bedrooms,
    bathrooms: u.bathrooms,
    baseRateKes: u.baseRateKes,
    weekendRateKes: u.weekendRateKes,
    amenities: Array.isArray(u.amenities) ? u.amenities : [],
    isActive: u.isActive,
    sortOrder: u.sortOrder,
    photos: photosByUnit[u.id] ?? [],
  }));
}

export async function getUnavailableRanges(
  unitId: number,
  fromDate: string,
  toDate: string,
  excludeBookingId?: number,
): Promise<DateRangeItem[]> {
  await expireOverdueHolds();

  const bookingConditions = [
    eq(bookings.unitId, unitId),
    inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES]),
    lt(bookings.checkIn, toDate),
    gt(bookings.checkOut, fromDate),
  ];
  if (excludeBookingId) {
    bookingConditions.push(ne(bookings.id, excludeBookingId));
  }

  const bookingRows = await db
    .select({
      checkIn: bookings.checkIn,
      checkOut: bookings.checkOut,
      status: bookings.status,
    })
    .from(bookings)
    .where(and(...bookingConditions));

  const blockRows = await db
    .select({
      startDate: blockedDates.startDate,
      endDate: blockedDates.endDate,
      reason: blockedDates.reason,
    })
    .from(blockedDates)
    .where(
      and(
        eq(blockedDates.unitId, unitId),
        lt(blockedDates.startDate, toDate),
        gt(blockedDates.endDate, fromDate),
      ),
    );

  const items: DateRangeItem[] = [
    ...bookingRows.map((b) => ({
      startDate: b.checkIn,
      endDate: b.checkOut,
      kind: (b.status === 'pending_payment' ? 'held' : 'booked') as 'held' | 'booked',
      label: b.status === 'pending_payment' ? 'Pending' : 'Booked',
    })),
    ...blockRows.map((bl) => ({
      startDate: bl.startDate,
      endDate: bl.endDate,
      kind: 'blocked' as const,
      label: bl.reason || 'Unavailable',
    })),
  ];

  return items;
}

export async function acquireUnitBookingLock(
  executor: Pick<typeof db, 'execute'>,
  unitId: number,
): Promise<void> {
  // Deterministic namespace offset so bookings and blocked_dates serialize per unit
  const lockKey = BigInt(720010000) + BigInt(unitId);
  await executor.execute(sql`SELECT pg_advisory_xact_lock(${lockKey}::bigint)`);
}

export async function checkRangeConflict(
  unitId: number,
  checkIn: string,
  checkOut: string,
  excludeBookingId?: number,
  executor: Pick<typeof db, 'select'> = db,
): Promise<string | null> {
  if (executor === db) {
    await expireOverdueHolds();
  }

  const bookingConditions = [
    eq(bookings.unitId, unitId),
    inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES]),
    lt(bookings.checkIn, checkOut),
    gt(bookings.checkOut, checkIn),
  ];
  if (excludeBookingId) {
    bookingConditions.push(ne(bookings.id, excludeBookingId));
  }

  const [bookingHit] = await executor
    .select({ status: bookings.status })
    .from(bookings)
    .where(and(...bookingConditions))
    .limit(1);

  if (bookingHit) {
    if (bookingHit.status === 'pending_payment') {
      return 'Selected dates are currently on a 2-hour hold awaiting confirmation or payment. Please try again later or pick other dates.';
    }
    return 'Those dates are already booked for this unit. Please choose different check-in or check-out dates.';
  }

  const [blockHit] = await executor
    .select({ reason: blockedDates.reason })
    .from(blockedDates)
    .where(
      and(
        eq(blockedDates.unitId, unitId),
        lt(blockedDates.startDate, checkOut),
        gt(blockedDates.endDate, checkIn),
      ),
    )
    .limit(1);

  if (blockHit) {
    return `Selected dates overlap a blocked period (${blockHit.reason || 'maintenance'}).`;
  }

  return null;
}

export function serializeBookingRow(
  row: typeof bookings.$inferSelect,
  unitName: string,
  freeCancellationHours: number,
  paymentList?: typeof payments.$inferSelect[],
): BookingRecord {
  const eligible =
    row.status === 'confirmed' || row.status === 'pending_payment'
      ? isFreeCancellationEligible(row.checkIn, row.customCheckInTime, freeCancellationHours)
      : false;

  return {
    id: row.id,
    reference: row.reference,
    unitId: row.unitId,
    unitName,
    guestName: row.guestName,
    guestPhone: row.guestPhone,
    guestEmail: row.guestEmail,
    checkIn: row.checkIn,
    checkOut: row.checkOut,
    nights: row.nights,
    customCheckInTime: row.customCheckInTime,
    customCheckOutTime: row.customCheckOutTime,
    guestCount: row.guestCount,
    status: row.status as BookingRecord['status'],
    paymentStatus: row.paymentStatus as BookingRecord['paymentStatus'],
    paymentMethod: row.paymentMethod as BookingRecord['paymentMethod'],
    nightlyBreakdown: Array.isArray(row.nightlyBreakdown) ? row.nightlyBreakdown : [],
    totalAmountKes: row.totalAmountKes,
    holdExpiresAt: row.holdExpiresAt ? row.holdExpiresAt.toISOString() : null,
    cancellationRequestedAt: row.cancellationRequestedAt
      ? row.cancellationRequestedAt.toISOString()
      : null,
    cancellationReason: row.cancellationReason,
    cancellationStatus: row.cancellationStatus as BookingRecord['cancellationStatus'],
    cancellationFreeEligible: eligible,
    source: row.source === 'walk_in' ? 'walk_in' : 'online',
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    payments: paymentList
      ? paymentList.map((p) => ({
          id: p.id,
          bookingId: p.bookingId,
          amountKes: p.amountKes,
          method: p.method,
          status: p.status,
          phoneNumber: p.phoneNumber,
          merchantRequestId: p.merchantRequestId,
          checkoutRequestId: p.checkoutRequestId,
          mpesaReceiptNumber: p.mpesaReceiptNumber,
          resultDesc: p.resultDesc,
          recordedBy: p.recordedBy,
          paidAt: p.paidAt ? p.paidAt.toISOString() : null,
          createdAt: p.createdAt.toISOString(),
        }))
      : undefined,
  };
}

export async function getAllSeasonalRatesForRange(checkIn: string, checkOut: string) {
  return db
    .select()
    .from(seasonalRates)
    .where(and(lt(seasonalRates.startDate, checkOut), gt(seasonalRates.endDate, checkIn)));
}

export async function getNotificationLogsWithRefs(limit = 100) {
  const rows = await db
    .select({
      id: notificationsLog.id,
      bookingId: notificationsLog.bookingId,
      channel: notificationsLog.channel,
      recipient: notificationsLog.recipient,
      eventType: notificationsLog.eventType,
      subject: notificationsLog.subject,
      messagePreview: notificationsLog.messagePreview,
      status: notificationsLog.status,
      providerNote: notificationsLog.providerNote,
      createdAt: notificationsLog.createdAt,
      bookingReference: bookings.reference,
    })
    .from(notificationsLog)
    .leftJoin(bookings, eq(notificationsLog.bookingId, bookings.id))
    .orderBy(desc(notificationsLog.createdAt))
    .limit(limit);

  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function getUnitCountAndActiveOccupancy(todayDate: string) {
  const allUnits = await db.select({ id: units.id }).from(units).where(eq(units.isActive, true));
  const totalUnitsCount = allUnits.length;
  const activeToday = await db
    .select({ unitId: bookings.unitId })
    .from(bookings)
    .where(
      and(
        or(eq(bookings.status, 'confirmed'), eq(bookings.status, 'checked_in')),
        sql`${bookings.checkIn} <= ${todayDate}`,
        sql`${bookings.checkOut} > ${todayDate}`,
      ),
    );
  const occupiedUnitIds = new Set(activeToday.map((r) => r.unitId));
  const occupancyRatePct =
    totalUnitsCount > 0 ? Math.round((occupiedUnitIds.size / totalUnitsCount) * 100) : 0;

  return {
    totalUnitsCount,
    activeStaysCount: occupiedUnitIds.size,
    occupancyRatePct,
  };
}
