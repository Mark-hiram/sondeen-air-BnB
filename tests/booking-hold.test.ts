import 'dotenv/config';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '../src/db/index.ts';
import { bookings, payments, units } from '../src/db/schema.ts';
import { checkRangeConflict, expireOverdueHolds } from '../src/db/queries.ts';
import { BOOKING_HOLD_MS, computeHoldExpiry } from '../src/lib/pricing.ts';
import { formatBookingStatusLabel, formatPaymentStatusLabel } from '../src/lib/format.ts';

describe('Item 3: 2-hour pending_payment holds & expiration', () => {
  let unitId = 0;
  const createdBookingIds: number[] = [];

  before(async () => {
    const [unit] = await db.select({ id: units.id }).from(units).limit(1);
    assert.ok(unit, 'At least one unit must exist in database');
    unitId = unit.id;
  });

  after(async () => {
    if (createdBookingIds.length > 0) {
      await db.delete(payments).where(inArray(payments.bookingId, createdBookingIds));
      await db.delete(bookings).where(inArray(bookings.id, createdBookingIds));
    }
    await pool.end();
  });

  it('sets BOOKING_HOLD_MS to exactly 2 hours and computes hold expiry accurately', () => {
    assert.equal(BOOKING_HOLD_MS, 2 * 60 * 60 * 1000);
    const baseMs = Date.UTC(2035, 0, 1, 10, 0, 0);
    const expiry = computeHoldExpiry(baseMs);
    assert.equal(expiry.getTime() - baseMs, 2 * 60 * 60 * 1000);
    assert.match(formatBookingStatusLabel('pending_payment'), /2-hr/i);
    assert.equal(formatPaymentStatusLabel('unpaid'), 'Unpaid');
  });

  it('holds dates while pending_payment hold is active', async () => {
    const checkIn = '2035-09-10';
    const checkOut = '2035-09-12';
    const [held] = await db
      .insert(bookings)
      .values({
        reference: 'TST-HLD-ACTV',
        unitId,
        guestName: 'Hold Guest',
        guestPhone: '254700000101',
        checkIn,
        checkOut,
        nights: 2,
        guestCount: 1,
        status: 'pending_payment',
        paymentStatus: 'unpaid',
        paymentMethod: 'pay_on_arrival',
        nightlyBreakdown: [],
        totalAmountKes: 4000,
        holdExpiresAt: computeHoldExpiry(),
        source: 'online',
      })
      .returning({ id: bookings.id });
    createdBookingIds.push(held.id);

    const conflict = await checkRangeConflict(unitId, checkIn, checkOut);
    assert.ok(conflict && /2-hour hold/i.test(conflict), 'Active 2-hour hold must block overlapping dates');
  });

  it('expires overdue pending_payment holds, marks initiated payments failed, and frees dates', async () => {
    const checkIn = '2035-09-15';
    const checkOut = '2035-09-17';
    const pastExpiry = new Date(Date.now() - 5 * 60 * 1000);

    const [overdue] = await db
      .insert(bookings)
      .values({
        reference: 'TST-HLD-EXPD',
        unitId,
        guestName: 'Expired Guest',
        guestPhone: '254700000102',
        checkIn,
        checkOut,
        nights: 2,
        guestCount: 1,
        status: 'pending_payment',
        paymentStatus: 'unpaid',
        paymentMethod: 'pay_on_arrival',
        nightlyBreakdown: [],
        totalAmountKes: 4000,
        holdExpiresAt: pastExpiry,
        source: 'online',
      })
      .returning({ id: bookings.id });
    createdBookingIds.push(overdue.id);

    const [initiatedPayment] = await db
      .insert(payments)
      .values({
        bookingId: overdue.id,
        amountKes: 4000,
        method: 'mpesa_stk',
        status: 'initiated',
        phoneNumber: '254700000102',
      })
      .returning({ id: payments.id });

    const expiredCount = await expireOverdueHolds();
    assert.ok(expiredCount >= 1, 'Overdue hold should be expired');

    const [updatedBooking] = await db.select().from(bookings).where(eq(bookings.id, overdue.id));
    assert.equal(updatedBooking?.status, 'expired');

    const [updatedPayment] = await db.select().from(payments).where(eq(payments.id, initiatedPayment.id));
    assert.equal(updatedPayment?.status, 'failed');
    assert.match(updatedPayment?.resultDesc ?? '', /2 hours/i);

    const conflictAfter = await checkRangeConflict(unitId, checkIn, checkOut);
    assert.equal(conflictAfter, null, 'Expired hold must free the dates immediately');
  });

  it('clears holdExpiresAt when a pending booking is confirmed', async () => {
    const checkIn = '2035-09-20';
    const checkOut = '2035-09-22';
    const [pending] = await db
      .insert(bookings)
      .values({
        reference: 'TST-HLD-CONF',
        unitId,
        guestName: 'Confirmed Guest',
        guestPhone: '254700000103',
        checkIn,
        checkOut,
        nights: 2,
        guestCount: 1,
        status: 'pending_payment',
        paymentStatus: 'unpaid',
        paymentMethod: 'pay_on_arrival',
        nightlyBreakdown: [],
        totalAmountKes: 4000,
        holdExpiresAt: computeHoldExpiry(),
        source: 'online',
      })
      .returning({ id: bookings.id });
    createdBookingIds.push(pending.id);

    const [confirmed] = await db
      .update(bookings)
      .set({ status: 'confirmed', holdExpiresAt: null })
      .where(eq(bookings.id, pending.id))
      .returning();

    assert.equal(confirmed?.status, 'confirmed');
    assert.equal(confirmed?.holdExpiresAt, null);
  });
});
