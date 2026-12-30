import 'dotenv/config';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eq, inArray } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { db, pool } from '../src/db/index.ts';
import { guestReviews } from '../src/db/schema.ts';
import { generateBookingReference } from '../src/lib/pricing.ts';
import { createRateLimiter } from '../src/middleware/rateLimit.ts';

function invokeLimiter(
  limiter: ReturnType<typeof createRateLimiter>,
  ip: string,
): { passed: boolean; status: number; headers: Record<string, string>; body: unknown } {
  let passed = false;
  let status = 200;
  let body: unknown = null;
  const headers: Record<string, string> = {};

  const req = { ip, socket: { remoteAddress: ip } } as unknown as Request;
  const res = {
    setHeader(name: string, val: string) {
      headers[name.toLowerCase()] = String(val);
    },
    status(code: number) {
      status = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;

  limiter(req, res, () => {
    passed = true;
  });

  return { passed, status, headers, body };
}

describe('Item 4: rate limiting, review approval moderation & longer booking refs', () => {
  const createdReviewIds: number[] = [];

  after(async () => {
    if (createdReviewIds.length > 0) {
      await db.delete(guestReviews).where(inArray(guestReviews.id, createdReviewIds));
    }
    await pool.end();
  });

  it('enforces sliding-window rate limits with HTTP 429 and Retry-After', () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      max: 3,
      keyPrefix: 'test-rl',
      message: 'Rate limited',
    });

    assert.equal(invokeLimiter(limiter, '198.51.100.10').passed, true);
    assert.equal(invokeLimiter(limiter, '198.51.100.10').passed, true);
    assert.equal(invokeLimiter(limiter, '198.51.100.10').passed, true);

    const blocked = invokeLimiter(limiter, '198.51.100.10');
    assert.equal(blocked.passed, false);
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers['retry-after']) >= 1, 'Retry-After header must be set');
    assert.equal(blocked.headers['x-ratelimit-remaining'], '0');

    // Separate client IP is not affected
    const otherClient = invokeLimiter(limiter, '198.51.100.20');
    assert.equal(otherClient.passed, true);

    limiter.reset();
    assert.equal(invokeLimiter(limiter, '198.51.100.10').passed, true);
  });

  it('generates unique, longer 10-character booking references', () => {
    const refPattern = /^SDB-\d{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/;
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const ref = generateBookingReference();
      assert.match(ref, refPattern, `Reference ${ref} must have 10-char unambiguous suffix`);
      assert.equal(seen.has(ref), false, 'References must not collide');
      seen.add(ref);
    }
  });

  it('hides new guest reviews until approved by staff', async () => {
    const [pending] = await db
      .insert(guestReviews)
      .values({
        guestName: 'Moderation Test Guest',
        unitName: 'Bedsitter',
        rating: 5,
        comment: 'Quiet compound and spotless room during our Nyeri visit.',
        stayLabel: 'December 2026',
      })
      .returning();
    createdReviewIds.push(pending.id);

    assert.equal(pending.isApproved, false, 'New reviews must default to is_approved = false');

    const visibleBefore = await db
      .select({ id: guestReviews.id })
      .from(guestReviews)
      .where(eq(guestReviews.isApproved, true));
    assert.equal(
      visibleBefore.some((r) => r.id === pending.id),
      false,
      'Unapproved review must not appear in public approved reviews',
    );

    await db
      .update(guestReviews)
      .set({ isApproved: true })
      .where(eq(guestReviews.id, pending.id));

    const visibleAfter = await db
      .select({ id: guestReviews.id })
      .from(guestReviews)
      .where(eq(guestReviews.isApproved, true));
    assert.equal(
      visibleAfter.some((r) => r.id === pending.id),
      true,
      'Approved review must appear in public approved reviews',
    );
  });
});
