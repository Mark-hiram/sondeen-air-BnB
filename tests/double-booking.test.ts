import 'dotenv/config';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '../src/db/index.ts';
import { blockedDates, bookings, units } from '../src/db/schema.ts';
import { acquireUnitBookingLock, checkRangeConflict, isPgErrorCode } from '../src/db/queries.ts';

describe('Item 1: double booking & booking-vs-block prevention', () => {
  let unitId = 0;
  const createdBookingIds: number[] = [];
  const createdBlockIds: number[] = [];

  // Far-future test window so real guest data is never touched
  const d1 = '2035-06-10';
  const d2 = '2035-06-13';
  const d3 = '2035-06-16';
  const refPrefix = 'TST-DBL-';

  before(async () => {
    const [unit] = await db.select({ id: units.id }).from(units).limit(1);
    assert.ok(unit, 'At least one unit must exist in database');
    unitId = unit.id;
  });

  after(async () => {
    if (createdBookingIds.length > 0) {
      await db.delete(bookings).where(inArray(bookings.id, createdBookingIds));
    }
    if (createdBlockIds.length > 0) {
      await db.delete(blockedDates).where(inArray(blockedDates.id, createdBlockIds));
    }
    await pool.end();
  });

  async function tryCreateBookingTx(ref: string, checkIn: string, checkOut: string, status = 'confirmed') {
    return db.transaction(async (tx) => {
      await acquireUnitBookingLock(tx, unitId);
      const conflict = await checkRangeConflict(unitId, checkIn, checkOut, undefined, tx);
      if (conflict) return { ok: false as const, reason: conflict };
      const [row] = await tx
        .insert(bookings)
        .values({
          reference: ref,
          unitId,
          guestName: 'Test Guest',
          guestPhone: '254700000001',
          checkIn,
          checkOut,
          nights: 3,
          guestCount: 1,
          status,
          paymentStatus: 'unpaid',
          paymentMethod: 'pay_on_arrival',
          nightlyBreakdown: [],
          totalAmountKes: 6000,
          source: 'online',
        })
        .returning({ id: bookings.id });
      createdBookingIds.push(row.id);
      return { ok: true as const, id: row.id };
    });
  }

  async function tryCreateBlockTx(startDate: string, endDate: string) {
    return db.transaction(async (tx) => {
      await acquireUnitBookingLock(tx, unitId);
      const conflict = await checkRangeConflict(unitId, startDate, endDate, undefined, tx);
      if (conflict) return { ok: false as const, reason: conflict };
      const [row] = await tx
        .insert(blockedDates)
        .values({
          unitId,
          startDate,
          endDate,
          reason: 'Test maintenance',
          createdBy: 'test@sondeep.local',
        })
        .returning({ id: blockedDates.id });
      createdBlockIds.push(row.id);
      return { ok: true as const, id: row.id };
    });
  }

  it('allows only one of two simultaneous bookings for the same dates', async () => {
    const [r1, r2] = await Promise.all([
      tryCreateBookingTx(`${refPrefix}A1`, d1, d2, 'pending_payment'),
      tryCreateBookingTx(`${refPrefix}A2`, d1, d2, 'confirmed'),
    ]);
    const successes = [r1, r2].filter((r) => r.ok);
    const failures = [r1, r2].filter((r) => !r.ok);
    assert.equal(successes.length, 1, 'Exactly one booking should succeed');
    assert.equal(failures.length, 1, 'The competing booking must be rejected');
  });

  it('keeps check-out day free for the next guest check-in', async () => {
    const adjacent = await tryCreateBookingTx(`${refPrefix}ADJ`, d2, d3, 'confirmed');
    assert.equal(adjacent.ok, true, 'Back-to-back check-in on previous check-out day must succeed');
  });

  it('enforces exclusion constraint directly in PostgreSQL (23P01)', async () => {
    let caughtError: unknown = null;
    try {
      await db.insert(bookings).values({
        reference: `${refPrefix}PGX`,
        unitId,
        guestName: 'Direct Insert',
        guestPhone: '254700000002',
        checkIn: d1,
        checkOut: d2,
        nights: 3,
        guestCount: 1,
        status: 'checked_in',
        paymentStatus: 'unpaid',
        paymentMethod: 'pay_on_arrival',
        nightlyBreakdown: [],
        totalAmountKes: 6000,
        source: 'online',
      });
    } catch (err) {
      caughtError = err;
    }
    assert.equal(isPgErrorCode(caughtError, '23P01'), true, 'PostgreSQL must throw 23P01 on overlapping active booking');
  });

  it('prevents simultaneous booking and manual block from overlapping', async () => {
    const bStart = '2035-07-01';
    const bEnd = '2035-07-04';
    const [bookRes, blockRes] = await Promise.all([
      tryCreateBookingTx(`${refPrefix}RACE`, bStart, bEnd, 'confirmed'),
      tryCreateBlockTx('2035-07-02', '2035-07-05'),
    ]);
    const successes = [bookRes, blockRes].filter((r) => r.ok);
    const failures = [bookRes, blockRes].filter((r) => !r.ok);
    assert.equal(successes.length, 1, 'Exactly one of booking or block should succeed');
    assert.equal(failures.length, 1, 'The overlapping booking or block must be blocked');
  });

  it('does not block overlapping dates when existing booking is cancelled', async () => {
    const cStart = '2035-08-01';
    const cEnd = '2035-08-03';
    const first = await tryCreateBookingTx(`${refPrefix}CAN1`, cStart, cEnd, 'confirmed');
    assert.equal(first.ok, true);
    if (first.ok) {
      await db.update(bookings).set({ status: 'cancelled' }).where(eq(bookings.id, first.id));
    }
    const second = await tryCreateBookingTx(`${refPrefix}CAN2`, cStart, cEnd, 'pending_payment');
    assert.equal(second.ok, true, 'Cancelled bookings must not prevent new bookings');
  });
});
