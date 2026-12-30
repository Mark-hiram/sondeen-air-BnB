import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { bookings, payments } from '../db/schema.ts';
import {
  extractCallbackMetadata,
  queryStkPushStatus,
  verifyCallbackPayment,
  type StkQueryResult,
} from './mpesa.ts';

export type CallbackOutcome =
  | { kind: 'invalid_payload'; reason: string }
  | { kind: 'not_found'; checkoutRequestId: string }
  | { kind: 'idempotent'; paymentId: number; status: string; bookingId: number }
  | { kind: 'failed'; paymentId: number; bookingId: number; reason: string }
  | {
      kind: 'verified_paid';
      paymentId: number;
      bookingId: number;
      receiptNumber: string;
      amountKes: number;
      bookingConfirmed: boolean;
    };

export async function processMpesaStkCallback(
  payload: unknown,
  options?: {
    verifyWithDaraja?: (checkoutRequestId: string) => Promise<StkQueryResult>;
  },
): Promise<CallbackOutcome> {
  const parsed = extractCallbackMetadata(payload);
  if (!parsed.checkoutRequestId) {
    return { kind: 'invalid_payload', reason: 'Missing CheckoutRequestID.' };
  }

  const checkoutRequestId = parsed.checkoutRequestId;
  const rawPayloadObj =
    payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};

  // First check payment row existence & idempotency before calling external Daraja query API
  const [preCheck] = await db
    .select()
    .from(payments)
    .where(eq(payments.checkoutRequestId, checkoutRequestId))
    .limit(1);

  if (!preCheck) {
    return { kind: 'not_found', checkoutRequestId };
  }

  if (preCheck.status === 'verified_paid' || preCheck.status === 'failed') {
    return {
      kind: 'idempotent',
      paymentId: preCheck.id,
      status: preCheck.status,
      bookingId: preCheck.bookingId,
    };
  }

  // Verify successful callback with Safaricom Daraja STK Query before mutating payment state
  let queryResult: StkQueryResult | undefined;
  if (parsed.resultCode === 0) {
    const verifier = options?.verifyWithDaraja ?? queryStkPushStatus;
    queryResult = await verifier(checkoutRequestId);
  }

  const check = verifyCallbackPayment({
    expectedAmountKes: preCheck.amountKes,
    parsed,
    queryResult,
  });

  return db.transaction(async (tx) => {
    // Lock the payment row to prevent concurrent duplicate callbacks from racing
    const lockedRes = await tx.execute(
      sql`SELECT id, booking_id, amount_kes, status FROM payments WHERE checkout_request_id = ${checkoutRequestId} FOR UPDATE`,
    );
    const lockedRow = lockedRes.rows[0] as
      | { id: number; booking_id: number; amount_kes: number; status: string }
      | undefined;

    if (!lockedRow) {
      return { kind: 'not_found', checkoutRequestId };
    }

    if (lockedRow.status === 'verified_paid' || lockedRow.status === 'failed') {
      return {
        kind: 'idempotent',
        paymentId: Number(lockedRow.id),
        status: lockedRow.status,
        bookingId: Number(lockedRow.booking_id),
      };
    }

    if (!check.verified) {
      await tx
        .update(payments)
        .set({
          status: 'failed',
          resultCode: parsed.resultCode !== null ? String(parsed.resultCode) : 'VERIFY_FAILED',
          resultDesc: check.reason,
          callbackPayload: rawPayloadObj,
        })
        .where(eq(payments.id, Number(lockedRow.id)));

      return {
        kind: 'failed',
        paymentId: Number(lockedRow.id),
        bookingId: Number(lockedRow.booking_id),
        reason: check.reason,
      };
    }

    const paidAt = new Date();
    const receiptNumber = parsed.mpesaReceiptNumber!;
    const receivedAmount = parsed.amount!;

    await tx
      .update(payments)
      .set({
        status: 'verified_paid',
        mpesaReceiptNumber: receiptNumber,
        phoneNumber: parsed.phoneNumber || preCheck.phoneNumber,
        resultCode: '0',
        resultDesc: parsed.resultDesc || 'Verified M-Pesa STK Push payment',
        callbackPayload: rawPayloadObj,
        paidAt,
      })
      .where(eq(payments.id, Number(lockedRow.id)));

    const [bookingRow] = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, Number(lockedRow.booking_id)))
      .limit(1);

    let bookingConfirmed = false;
    if (bookingRow) {
      const paidSumRows = await tx
        .select({ total: sql<number>`COALESCE(SUM(${payments.amountKes}), 0)::int` })
        .from(payments)
        .where(
          and(
            eq(payments.bookingId, bookingRow.id),
            eq(payments.status, 'verified_paid'),
          ),
        );
      const totalPaid = Number(paidSumRows[0]?.total ?? 0);
      const isFullyPaid = totalPaid >= bookingRow.totalAmountKes;
      const shouldConfirm = bookingRow.status === 'pending_payment' && isFullyPaid;
      bookingConfirmed = shouldConfirm;

      await tx
        .update(bookings)
        .set({
          paymentStatus: isFullyPaid ? 'paid' : 'pending',
          paymentMethod: 'mpesa',
          status: shouldConfirm ? 'confirmed' : bookingRow.status,
          holdExpiresAt: shouldConfirm || isFullyPaid ? null : bookingRow.holdExpiresAt,
          updatedAt: paidAt,
        })
        .where(eq(bookings.id, bookingRow.id));
    }

    return {
      kind: 'verified_paid',
      paymentId: Number(lockedRow.id),
      bookingId: Number(lockedRow.booking_id),
      receiptNumber,
      amountKes: receivedAmount,
      bookingConfirmed,
    };
  });
}
