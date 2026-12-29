import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { staffUsers } from '../db/schema.ts';
import type { StaffRole } from '../types.ts';

export interface StaffProfile {
  id: number;
  uid: string | null;
  email: string;
  displayName: string;
  role: StaffRole;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  staff?: StaffProfile;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Token verification failed:', error);
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
};

export const requireStaff = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const uid = req.user.uid;
    const email = (req.user.email ?? '').trim().toLowerCase();
    const displayName = (req.user.name as string | undefined)?.trim() || email.split('@')[0] || 'Staff';

    if (!email) {
      res.status(403).json({ error: 'A verified email address is required for staff access.' });
      return;
    }

    // 1. Existing staff matched by Firebase UID
    let [member] = await db.select().from(staffUsers).where(eq(staffUsers.uid, uid)).limit(1);

    // 2. Pre-invited staff matched by email
    if (!member) {
      const [invited] = await db
        .select()
        .from(staffUsers)
        .where(sql`LOWER(${staffUsers.email}) = ${email}`)
        .limit(1);
      if (invited) {
        const [updated] = await db
          .update(staffUsers)
          .set({ uid, displayName: invited.displayName || displayName })
          .where(eq(staffUsers.id, invited.id))
          .returning();
        member = updated;
      }
    }

    // 3. Configured OWNER_EMAIL or first-run owner claim when no staff exist yet
    if (!member) {
      const configuredOwner = (process.env['OWNER_EMAIL'] ?? '').trim().toLowerCase();
      const [countRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(staffUsers);
      const isFirstUser = Number(countRow?.count ?? 0) === 0;
      const matchesConfiguredOwner = configuredOwner.length > 0 && email === configuredOwner;

      if (matchesConfiguredOwner || isFirstUser) {
        const [created] = await db
          .insert(staffUsers)
          .values({
            uid,
            email,
            displayName,
            role: 'owner',
            isActive: true,
          })
          .onConflictDoUpdate({
            target: staffUsers.email,
            set: { uid, role: 'owner', isActive: true },
          })
          .returning();
        member = created;
      }
    }

    if (!member || !member.isActive) {
      res.status(403).json({
        error: 'Access denied. Ask the Sondeep Air BnB owner to invite your email under Staff Accounts.',
      });
      return;
    }

    req.staff = {
      id: member.id,
      uid: member.uid,
      email: member.email,
      displayName: member.displayName,
      role: member.role === 'owner' ? 'owner' : 'caretaker',
    };
    next();
  } catch (error) {
    console.error('Staff authorization error:', error);
    res.status(500).json({ error: 'Unable to verify staff permissions right now.' });
  }
};

export const requireOwner = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.staff || req.staff.role !== 'owner') {
    res.status(403).json({ error: 'Owner permissions are required for this action.' });
    return;
  }
  next();
};
