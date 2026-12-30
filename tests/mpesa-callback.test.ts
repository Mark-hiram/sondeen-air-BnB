import 'dotenv/config';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '../src/db/index.ts';
import { bookings, payments, units } from '../src/db/schema.ts';
import {
  PAYMENT_IN_PROGRESS_HOLD_MS,
  extendHoldForPaymentInProgress,
  extractCallbackMetadata,
  getMpesaBaseUrl,
  getMpesaEnv,
  isMpesaConfigured,
  verifyCallbackPayment,
  verifyCallbackSecret,
} from '../src/lib/mpesa.ts';
import { processMpesaStkCallback } from '../src/lib/mpesaCallback.ts';

function buildStkPayload(params: {
  checkoutRequestId: string;
  resultCode: number;
  resultDesc?: string;
  amount?: number;
  receipt?: string;
  phone?: string;
}) {
  const items: Array<{ Name: string; Value: string | number }> = [];
  if (params.amount !== undefined) items.push({ Name: 'Amount', Value: params.amount });
  if (params.receipt !== undefined) items.push({ Name: 'MpesaReceiptNumber', Value: params.receipt });
  if (params.phone !== undefined) items.push({ Name: 'PhoneNumber', Value: params.phone });

  return {
    Body: {
      stkCallback: {
        MerchantRequestID: 'MERCH-TEST-1',
        CheckoutRequestID: params.checkoutRequestId,
        ResultCode: params.resultCode,
        ResultDesc: params.resultDesc ?? 'Processed',
        ...(items.length > 0 ? { CallbackMetadata: { Item: items } } : {}),
      },
    },
  };
}

describe('Item 5: Daraja M-Pesa STK Push verification, idempotency & hold extension', () => {
  let unitId = 0;
  const createdBookingIds: number[] = [];
  const origEnv: Record<string, string | undefined> = {};

  before(async () => {
    for (const key of [
      'MPESA_ENV',
      'MPESA_CONSUMER_KEY',
      'MPESA_CONSUMER_SECRET',
      'MPESA_SHORTCODE',
      'MPESA_PASSKEY',
      'MPESA_CALLBACK_URL',
      'MPESA_CALLBACK_SECRET',
    ]) {
      origEnv[key] = process.env[key];
      delete process.env[key];
    }

    const [unit] = await db.select({ id: units.id }).from(units).limit(1);
    assert.ok(unit, 'At least one unit must exist');
    unitId = unit.id;
  });

  after(async () => {
    for (const [key, val] of Object.entries(origEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }

    if (createdBookingIds.length > 0) {
      await db.delete(payments).where(inArray(payments.bookingId, createdBookingIds));
      await db.delete(bookings).where(inArray(bookings.id, createdBookingIds));
    }
    await pool.end();
  });

  async function seedPendingBookingWithPayment(ref: string, checkoutRequestId: string, checkIn: string, checkOut: string, amountKes: number) {
    const [b] = await db
      .insert(bookings)
      .values({
        reference: ref,
        unitId,
        guestName: 'M-Pesa Test Guest',
        guestPhone: '254712345678',
        checkIn,
        checkOut,
        nights: 2,
        guestCount: 1,
        status: 'pending_payment',
        paymentStatus: 'pending',
        paymentMethod: 'pay_on_arrival',
        nightlyBreakdown: [],
        totalAmountKes: amountKes,
        holdExpiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
        source: 'online',
      })
      .returning();
    createdBookingIds.push(b.id);

    const [p] = await db
      .insert(payments)
      .values({
        bookingId: b.id,
        amountKes,
        method: 'mpesa_stk',
        status: 'initiated',
        phoneNumber: '254712345678',
        checkoutRequestId,
      })
      .returning();

    return { booking: b, payment: p };
  }

  it('defaults to sandbox environment and reports unconfigured when env vars are missing', () => {
    assert.equal(getMpesaEnv(), 'sandbox');
    assert.equal(getMpesaBaseUrl(), 'https://sandbox.safaricom.co.ke');
    assert.equal(isMpesaConfigured(), false);
  });

  it('verifies callback secret using constant-time comparison when set', () => {
    process.env['MPESA_CALLBACK_SECRET'] = 'super-secret-token-123';
    assert.equal(verifyCallbackSecret('super-secret-token-123'), true);
    assert.equal(verifyCallbackSecret('wrong-token'), false);
    assert.equal(verifyCallbackSecret(undefined), false);
    delete process.env['MPESA_CALLBACK_SECRET'];
  });

  it('only lengthens hold when payment is in progress and never shortens longer holds', () => {
    const now = Date.UTC(2035, 0, 1, 10, 0, 0);
    const shortHold = new Date(now + 5 * 60 * 1000);
    const longHold = new Date(now + 2 * 60 * 60 * 1000);

    const extendedShort = extendHoldForPaymentInProgress(shortHold, now);
    assert.equal(extendedShort.getTime(), now + PAYMENT_IN_PROGRESS_HOLD_MS);

    const keptLong = extendHoldForPaymentInProgress(longHold, now);
    assert.equal(keptLong.getTime(), longHold.getTime());
  });

  it('parses callback metadata and rejects underpayment or missing receipt', () => {
    const parsed = extractCallbackMetadata(
      buildStkPayload({
        checkoutRequestId: 'ws_CO_META',
        resultCode: 0,
        amount: 1500,
        receipt: 'UBA12345XY',
        phone: '254712345678',
      }),
    );
    assert.equal(parsed.amount, 1500);
    assert.equal(parsed.mpesaReceiptNumber, 'UBA12345XY');

    const underpaid = verifyCallbackPayment({ expectedAmountKes: 2000, parsed });
    assert.equal(underpaid.verified, false);
    assert.match(underpaid.reason, /less than expected/i);

    const missingReceipt = verifyCallbackPayment({
      expectedAmountKes: 1500,
      parsed: { ...parsed, mpesaReceiptNumber: null },
    });
    assert.equal(missingReceipt.verified, false);
  });

  it('rejects callback if Daraja STK Query verification fails', async () => {
    const { booking, payment } = await seedPendingBookingWithPayment(
      'TST-MP-SPOOF',
      'ws_CO_SPOOF_01',
      '2035-10-01',
      '2035-10-03',
      4000,
    );

    const outcome = await processMpesaStkCallback(
      buildStkPayload({
        checkoutRequestId: 'ws_CO_SPOOF_01',
        resultCode: 0,
        amount: 4000,
        receipt: 'FAKE12345',
      }),
      {
        verifyWithDaraja: async () => ({
          ok: true,
          resultCode: '1032',
          resultDesc: 'Request cancelled by user',
        }),
      },
    );

    assert.equal(outcome.kind, 'failed');

    const [bAfter] = await db.select().from(bookings).where(eq(bookings.id, booking.id));
    assert.equal(bAfter?.status, 'pending_payment');
    assert.notEqual(bAfter?.paymentStatus, 'paid');

    const [pAfter] = await db.select().from(payments).where(eq(payments.id, payment.id));
    assert.equal(pAfter?.status, 'failed');
  });

  it('marks verified payment as paid, confirms booking, and handles repeated callbacks idempotently', async () => {
    const { booking, payment } = await seedPendingBookingWithPayment(
      'TST-MP-OK',
      'ws_CO_OK_01',
      '2035-10-05',
      '2035-10-07',
      4000,
    );

    const payload = buildStkPayload({
      checkoutRequestId: 'ws_CO_OK_01',
      resultCode: 0,
      amount: 4000,
      receipt: 'UCB9K812ZZ',
      phone: '254712345678',
    });
    const verifier = async () => ({ ok: true, resultCode: '0', resultDesc: 'The service request is processed successfully.' });

    // Deliver two identical callbacks simultaneously
    const [o1, o2] = await Promise.all([
      processMpesaStkCallback(payload, { verifyWithDaraja: verifier }),
      processMpesaStkCallback(payload, { verifyWithDaraja: verifier }),
    ]);
    const kinds = [o1.kind, o2.kind].sort();
    assert.deepEqual(kinds, ['idempotent', 'verified_paid']);

    // Deliver a third sequential duplicate callback
    const o3 = await processMpesaStkCallback(payload, { verifyWithDaraja: verifier });
    assert.equal(o3.kind, 'idempotent');

    const [bAfter] = await db.select().from(bookings).where(eq(bookings.id, booking.id));
    assert.equal(bAfter?.status, 'confirmed');
    assert.equal(bAfter?.paymentStatus, 'paid');
    assert.equal(bAfter?.holdExpiresAt, null);

    const [pAfter] = await db.select().from(payments).where(eq(payments.id, payment.id));
    assert.equal(pAfter?.status, 'verified_paid');
    assert.equal(pAfter?.mpesaReceiptNumber, 'UCB9K812ZZ');
  });
});
