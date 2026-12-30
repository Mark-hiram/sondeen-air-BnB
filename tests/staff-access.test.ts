import 'dotenv/config';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Response } from 'express';
import { inArray } from 'drizzle-orm';
import { db, pool } from '../src/db/index.ts';
import { staffUsers } from '../src/db/schema.ts';
import { requireStaff, type AuthRequest } from '../src/middleware/auth.ts';

function createMockRes() {
  let statusCode = 200;
  let body: Record<string, unknown> = {};
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: Record<string, unknown>) {
      body = payload;
      return res;
    },
  };
  return {
    res: res as unknown as Response,
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

describe('Item 2: requireStaff email verification & strict OWNER_EMAIL access', () => {
  const origOwner = process.env['OWNER_EMAIL'];
  const testEmails = [
    'test-unverified-owner@sondeep.local',
    'test-stranger@sondeep.local',
    'test-owner@sondeep.local',
    'test-invited@sondeep.local',
  ];

  after(async () => {
    if (origOwner === undefined) {
      delete process.env['OWNER_EMAIL'];
    } else {
      process.env['OWNER_EMAIL'] = origOwner;
    }
    await db.delete(staffUsers).where(inArray(staffUsers.email, testEmails));
    await pool.end();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const req = {} as AuthRequest;
    const mock = createMockRes();
    let nextCalled = false;
    await requireStaff(req, mock.res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(mock.getStatus(), 401);
  });

  it('rejects users with email_verified = false even if matching OWNER_EMAIL', async () => {
    process.env['OWNER_EMAIL'] = 'test-unverified-owner@sondeep.local';
    const req = {
      user: {
        uid: 'uid-unverified-owner',
        email: 'test-unverified-owner@sondeep.local',
        email_verified: false,
      },
    } as unknown as AuthRequest;
    const mock = createMockRes();
    let nextCalled = false;
    await requireStaff(req, mock.res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(mock.getStatus(), 403);
  });

  it('rejects uninvited verified users when they do not match OWNER_EMAIL', async () => {
    process.env['OWNER_EMAIL'] = 'test-owner@sondeep.local';
    const req = {
      user: {
        uid: 'uid-stranger',
        email: 'test-stranger@sondeep.local',
        email_verified: true,
      },
    } as unknown as AuthRequest;
    const mock = createMockRes();
    let nextCalled = false;
    await requireStaff(req, mock.res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(mock.getStatus(), 403);
  });

  it('grants automatic owner access strictly to verified OWNER_EMAIL', async () => {
    process.env['OWNER_EMAIL'] = 'TEST-OWNER@sondeep.local';
    const req = {
      user: {
        uid: 'uid-real-owner',
        email: 'test-owner@sondeep.local',
        email_verified: true,
        name: 'Configured Owner',
      },
    } as unknown as AuthRequest;
    const mock = createMockRes();
    let nextCalled = false;
    await requireStaff(req, mock.res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(req.staff?.role, 'owner');
    assert.equal(req.staff?.email, 'test-owner@sondeep.local');
  });

  it('grants access to pre-invited verified caretaker and binds their UID', async () => {
    await db.insert(staffUsers).values({
      email: 'test-invited@sondeep.local',
      displayName: 'Invited Caretaker',
      role: 'caretaker',
      isActive: true,
    });

    const req = {
      user: {
        uid: 'uid-invited-123',
        email: 'test-invited@sondeep.local',
        email_verified: true,
      },
    } as unknown as AuthRequest;
    const mock = createMockRes();
    let nextCalled = false;
    await requireStaff(req, mock.res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(req.staff?.role, 'caretaker');
    assert.equal(req.staff?.uid, 'uid-invited-123');
  });
});
